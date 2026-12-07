"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { captureLocalDay } from "@/lib/capture-calendar";
import { conversationTakeaways } from "@/lib/conversation-takeaways";
import { inferInteractionWithOpenAI } from "@/lib/interaction-inference";
import { extractAttributedTurns } from "@/lib/meeting-observations";
import { listRelationships,inspectGranolaImport,commitGranolaImport } from "@/lib/relationship-store";
import {relationshipMemoryVersion} from "@/lib/relationship-memory-version";
import { reviewedMeetingCompletionTokens } from "@/lib/commitment-evidence";
import { commitmentCompletionCandidates, type RelationshipRecord,type RelationshipSource } from "@/lib/relationship-record";
import { savedEvidenceHref } from "@/lib/attention-evidence";
import { GranolaError, TooLarge, instant } from "@/lib/granola/reader";
import { digest,evidenceSpans,factKey,matchesAttendee,noteBinding,reviewedDay,reviewTurns } from "@/lib/granola/meeting";
import { granolaReceiptFor } from "@/lib/granola/receipts";
import { endSession,granolaSession } from "@/lib/granola/session";

export type GranolaView =
  | {kind:"list";items:{handle:string;title:string;created:string;status:string}[];next:string|null}
  | {kind:"review";handle:string;person:string;title:string;day:string;scheduledDay:string;timedDay:string;needsSpeaker:boolean;ownerLabel:string;otherLabel:string;range:{from:string;to:string}|null;partial:boolean;count:number}
  | {kind:"large";handle:string;suggestedStart:string}
  | {kind:"overlap";message:string}
  | {kind:"saved";href:string;person:string;takeaways:{label:string;value:string}[]}
  | {kind:"error";message:string};
async function attempt(fn:()=>Promise<GranolaView>, uncertain=false):Promise<GranolaView> {
  try {return await fn();} catch(error) {
    return {kind:"error",message:error instanceof GranolaError ? error.message : uncertain ?
      "Save could not be confirmed. Reopen the meeting to check its receipt before retrying." : "The meeting could not be reviewed. Open Granola again."};
  }
}
function saved(person:RelationshipRecord,source:RelationshipSource):GranolaView {
  return {kind:"saved",person:person.personLabel,href:savedEvidenceHref(person.id,source.id),takeaways:conversationTakeaways(person,source)};
}
export async function listGranola(before:string, more?:string) {
  return attempt(async()=>{
    const session=await granolaSession(!more);
    const page=more ? session.take(more) : {kind:"page" as const,before,cursors:[] as string[]};
    if (page.kind!=="page" || page.cursors.length>30) throw new GranolaError("Start another creation-date search.");
    const {items,cursor}=await session.reader.list(page.before,page.cursors);
    const people=await listRelationships();
    session.clear();
    return {kind:"list",items:items.map(n=>{
      const receipt=granolaReceiptFor(people,session.scope,n.id);
      let status="";
      if (receipt) {
        const prior=receipt.source.granola!;
        status=prior.version!==n.version ? "Changed since import" : prior.range ? "Passage previously imported" : "Previously imported";
      }
      return {handle:session.put({kind:"note",id:n.id,version:n.version,window:null}),title:n.title,created:n.created,status};
    }),next:cursor ? session.put({kind:"page",before:page.before,cursors:[...page.cursors,cursor]}) : null};
  });
}
export async function selectGranola(handle:string, from?:string) {
  return attempt(async()=>{
    const session=await granolaSession();
    const selected=session.take(handle);
    const selection=session.beginSelection();
    if (from && selected.kind!=="passage") throw new GranolaError("Open the full meeting first.");
    const item=selected.kind==="passage" ? selected.pick : selected;
    if (item.kind!=="note") throw new GranolaError("Choose an eligible meeting.");
    const start=from ? instant(from) : null;
    const window=start ? {from:start,to:new Date(Date.parse(start)+300_000).toISOString()} : null;
    const pick={...item,window};
    const note=await selection.reader.note(item.id,item.version);
    const people=await listRelationships();
    const today=captureLocalDay(new Date().toISOString(),session.zone);
    const matches=people.filter(p=>matchesAttendee(p,note.other.email,today));
    if (matches.length!==1) throw new GranolaError("A unique saved person with a confirmed matching email is required. New or ambiguous people need separate review.");
    const person=matches[0];
    try {
      const turns=await selection.reader.transcript(item.id,window);
      const reviewed=reviewTurns(note,turns,session.zone,window);
      if (reviewed.day>today) throw new GranolaError("The transcript gives a future encounter date. Import withheld.");
      const metadata=noteBinding(note);
      if (noteBinding(await selection.reader.note(item.id,item.version))!==metadata) throw new GranolaError("The meeting metadata changed. Review it again.");
      if (reviewed.day && !reviewed.needsSpeaker) {
        const prior=await inspectGranolaImport({scope:session.scope,noteId:item.id,version:item.version,personId:person.id,email:note.other.email,
          day:reviewed.day,digest:digest([reviewed.digest,person.id,reviewed.day,"named-pair"])},today);
        selection.current();
        if (prior.kind==="saved") return saved(prior.person,prior.source);
        if (prior.kind==="overlap") return {kind:"overlap",message:prior.label};
      }
      selection.current();
      const token=session.put({kind:"review",pick,personId:person.id,expectedVersion:relationshipMemoryVersion(person),expectedLabel:person.personLabel,email:note.other.email,
        digest:reviewed.digest,metadata,turns,supportedDay:reviewed.day,needsSpeaker:reviewed.needsSpeaker});
      return {kind:"review",handle:token,title:note.title,person:person.personLabel,day:reviewed.day,needsSpeaker:reviewed.needsSpeaker,
        ownerLabel:reviewed.ownerLabel,otherLabel:reviewed.otherLabel,scheduledDay:reviewed.scheduledDay,timedDay:reviewed.timedDay,range:window,partial:!!window,count:turns.length};
    } catch(error) {
      selection.current();
      if (error instanceof TooLarge) return {kind:"large",handle:session.put({kind:"passage",pick:item}),suggestedStart:note.scheduled?.slice(0,16) ?? ""};
      throw error;
    }
  });
}
export async function saveGranola(handle:string, chosenDay:string, confirmSpeaker:boolean, consent:boolean) {
  return attempt(async()=>{
    if (consent!==true) throw new GranolaError("Consent is required for interpretation and save.");
    const session=await granolaSession(), review=session.take(handle);
    if (review.kind!=="review" || (review.needsSpeaker && confirmSpeaker!==true)) throw new GranolaError("Confirm the speakers before saving.");
    const today=captureLocalDay(new Date().toISOString(),session.zone);
    const day=reviewedDay(review.supportedDay,chosenDay,today);
    const {id,version,window}=review.pick;
    const checkReview=()=>{if (session.take(handle)!==review) throw new GranolaError("This selection was replaced. Review again.");};
    const turns=review.turns;
    const note=await session.reader.note(id,version);
    if (noteBinding(note)!==review.metadata) throw new GranolaError("The meeting metadata changed. Review it again.");
    const speakerReview=review.needsSpeaker ? "confirmed-pair" : "named-pair";
    const input={scope:session.scope,noteId:id,version,personId:review.personId,email:review.email,day,
      digest:digest([review.digest,review.personId,day,speakerReview])};
    const prior=await inspectGranolaImport(input,today);
    checkReview();
    if (prior.person.personLabel!==review.expectedLabel) throw new GranolaError("The selected person changed. Reopen the meeting.");
    if (prior.kind==="saved") return saved(prior.person,prior.source);
    if (prior.kind==="overlap") return {kind:"overlap",message:prior.label};
    if (relationshipMemoryVersion(prior.person)!==review.expectedVersion) throw new GranolaError("The saved relationship changed. Open the meeting again.");
    const result=await session.commitOnce(handle,input.digest,async()=>{
      if (!turns) throw new GranolaError("This review ended. Reopen the meeting to check its receipt.");
      const checked=reviewTurns(note,turns,session.zone,window);
      if (checked.digest!==review.digest) throw new GranolaError("The reviewed source changed. Open a fresh review.");
      const local=extractAttributedTurns(checked.text);
      if (!session.fictional && (process.env.RA_PERSONAL_GRANOLA_MODEL_APPROVED!=="yes" || !process.env.OPENAI_RELATIONSHIP_MODEL))
        throw new GranolaError("Granola interpretation requires separate private model approval.");
      const {extraction}=session.fictional ? local : await inferInteractionWithOpenAI({personLabel:prior.person.personLabel,
        interactionDate:day,transcript:checked.text,sourceLabel:"Granola conversation",sourceMethod:"granola"},{
        apiKey:process.env.OPENAI_API_KEY ?? "",model:process.env.OPENAI_RELATIONSHIP_MODEL}).catch(()=>{throw new GranolaError("Interpretation did not complete. No Granola memory was written.");});
      if (noteBinding(await session.reader.note(id,version))!==review.metadata) throw new GranolaError("The meeting changed during interpretation. Review it again.");
      const candidates=(window ? [] : commitmentCompletionCandidates(prior.person,day)).map(({token,loop,latestPromiseDay,historyItem})=>({
        token,commitment:loop.commitment,owner:loop.owner,latestPromiseDay,withdrawn:!!historyItem}));
      extraction.completedCommitmentTokens=reviewedMeetingCompletionTokens(checked.text,prior.person.personLabel,day,candidates);
      const source:RelationshipSource={id:"granola:"+randomUUID(),source:"transcript",label:"Granola conversation",observedAt:day,
        ownerObservations:local.owner,granola:{scope:session.scope,noteId:id,version,range:window,digest:input.digest,relationshipId:prior.person.id,
          observations:{metadata:review.metadata,threads:[],promises:[]},speakerReview,importedAt:new Date().toISOString(),url:note.url,spans:evidenceSpans(turns,extraction.durableFacts)}};
      const committed=await commitGranolaImport(input,source,extraction,today,review.expectedVersion,checkReview);
      review.turns=null;
      return committed;
    });
    revalidatePath("/","layout");
    const current=await inspectGranolaImport(input,today);
    session.check();
    if (current.kind!=="saved" || current.source.id!==result.source.id) throw new GranolaError("The saved meeting changed. Reopen its history.");
    return saved(current.person,current.source);
  },true);
}
export async function cancelGranola() {await endSession();}
export async function readGranolaPassage(personId:string,sourceId:string,claim:string) {
  try {
    const session=await granolaSession("evidence");
    const people=await listRelationships();
    const person=people.find(p=>p.id===personId);
    const source=person?.sources.find(s=>s.id===sourceId);
    const r=source?.granola, span=r?.spans.find(s=>s.claim===claim);
    if (!r || !span || !person || r.scope!==session.scope || !person.durableFacts.some(f=>f.sourceIds.includes(sourceId) &&
        f.id===span.factId && f.lastObservedAt===source!.observedAt && factKey(f)===claim)) throw new GranolaError("An exact supporting passage is unavailable for this memory.");
    const note=await session.reader.note(r.noteId,r.version);
    if (!r.observations || r.observations.metadata!==noteBinding(note)) throw new GranolaError("The original speaker and attendee binding cannot be verified.");
    const today=captureLocalDay(new Date().toISOString(),session.zone);
    const unique=(records:RelationshipRecord[])=>{
      const matched=records.filter(p=>matchesAttendee(p,note.other.email,today));
      return matched.length===1 && matched[0].id===personId;
    };
    if (!unique(people)) throw new GranolaError("The saved person no longer matches uniquely.");
    const turns=await session.reader.transcript(r.noteId,span);
    const t=turns.length===1 && turns[0];
    if (!t || t.role!=="them" || t.source!=="speaker" || (t.name ? t.name.toLowerCase()!==note.other.name.toLowerCase() : r.speakerReview!=="confirmed-pair" || !t.label) || t.start!==span.from || t.end!==span.to || digest(t)!==span.turn ||
        !matchesAttendee(person,note.other.email,captureLocalDay(new Date().toISOString(),session.zone))) throw new GranolaError("The supporting passage has changed or cannot be verified.");
    if (noteBinding(await session.reader.note(r.noteId,r.version))!==r.observations.metadata) throw new GranolaError("The meeting changed during the passage check.");
    const records=await listRelationships();
    const current=records.find(p=>p.id===personId);
    const currentSource=current?.sources.find(s=>s.id===sourceId);
    if (!current || !unique(records) || currentSource?.granola?.digest!==r.digest || current.personLabel!==person.personLabel ||
        !current.durableFacts.some(f=>f.sourceIds.includes(sourceId) && f.id===span.factId && f.lastObservedAt===currentSource.observedAt && factKey(f)===claim))
      throw new GranolaError("The saved claim changed. Reopen the source.");
    session.check();
    return {text:t.text,message:"Verified against Granola · "+person.personLabel};
  } catch(error) {return {text:"",message:error instanceof GranolaError ? error.message : "The original passage is unavailable."};}
}

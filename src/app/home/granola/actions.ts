"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { captureLocalDay } from "@/lib/capture-calendar";
import { conversationTakeaways } from "@/lib/conversation-takeaways";
import { interpretPreparedSelection, prepareSelectedRequest, SelectionLimit, type SelectedTurn } from "@/lib/selected-conversation";
import {selectedBudget} from "../../../../scripts/granola-pilot-grant.mjs";
import { authorizeSelectedTransfer, checkSelectedPayload, withSelectedPermission } from "@/lib/granola/write-permission";
import { extractAttributedTurns } from "@/lib/meeting-observations";
import { listRelationships,inspectGranolaImport,commitGranolaImport } from "@/lib/relationship-store";
import {relationshipMemoryVersion} from "@/lib/relationship-memory-version";
import { reviewedMeetingCompletionTokens } from "@/lib/commitment-evidence";
import { commitmentCompletionCandidates, type RelationshipRecord,type RelationshipSource } from "@/lib/relationship-record";
import { savedEvidenceHref } from "@/lib/attention-evidence";
import { GranolaError, TooLarge, instant, type Turn } from "@/lib/granola/reader";
import { digest,evidenceSpans,factKey,matchesAttendee,noteBinding,headerBinding,reviewMetadata,reviewedDay,reviewTurns } from "@/lib/granola/meeting";
import { eligibleCorrespondents,granolaReceiptFor } from "@/lib/granola/receipts";
import { openSession,endSession,granolaSession,type Review } from "@/lib/granola/session";

export type GranolaView =
  | {kind:"list";items:{handle:string;title:string;created:string;status:string}[];next:string|null}
  | {kind:"choice";handle:string;suggested:string;until:number}
  | {kind:"checked";message:string}
  | {kind:"review";handle:string;until:number;person:string;title:string;day:string;scheduledDay:string;timedDay:string;needsSpeaker:boolean;ownerLabel:string;otherLabel:string;range:{from:string;to:string}|null;partial:boolean;count:number}
  | {kind:"permission";handle:string;day:string;person:string;model:string;title:string;count:number;omitted:number;range:Review["pick"]["window"];until:number;fixture:boolean}
  | {kind:"large";handle:string;suggestedStart:string;modelLimit?:"size"|"private"}
  | {kind:"overlap";message:string}
  | {kind:"saved";range:Review["pick"]["window"];day:string;href:string;person:string;takeaways:{label:string;value:string}[]}
  | {kind:"error";message:string};
async function attempt(fn:()=>Promise<GranolaView>, uncertain=false):Promise<GranolaView> {
  try {return await fn();} catch(error) {
    return {kind:"error",message:error instanceof GranolaError ? error.message : uncertain ?
      "Save could not be confirmed. Reopen the meeting to check its receipt before retrying." : "The meeting could not be reviewed. Open Granola again."};
  }
}
function saved(person:RelationshipRecord,source:RelationshipSource):GranolaView {
  return {kind:"saved",range:source.granola?.range ?? null,day:source.observedAt,person:person.personLabel,href:savedEvidenceHref(person.id,source.id),takeaways:conversationTakeaways(person,source)};
}
export async function startGranola(expectedPerson?:string) {
  try {
    if (expectedPerson !== undefined && (typeof expectedPerson !== "string" || !expectedPerson || expectedPerson.length > 120)) throw Error();
    return {ok:true as const,...await openSession(expectedPerson)};
  }
  catch {return {ok:false as const,message:"Open Granola using the private loopback connection."};}
}
export async function listGranola(before:string, more?:string, challenge?:string) {
  return attempt(async()=>{
    const session=await granolaSession();
    if (!challenge || session.challenge!==challenge) throw new GranolaError("Private cookie or session missing. List meetings again.");
    const selection=session.beginSelection();
    const page=more ? session.take(more) : {kind:"page" as const,before,cursors:[] as string[]};
    if (page.kind!=="page" || page.cursors.length>30) throw new GranolaError("Start another creation-date search.");
    const {items,cursor}=await selection.reader.list(page.before,page.cursors);
    const people=await listRelationships();
    selection.current();session.clear();
    return {kind:"list",items:items.map(n=>{
      const receipt=granolaReceiptFor(people,session.scope,n.id);
      let status="";
      if (receipt) {
        const prior=receipt.source.granola!;
        status=prior.version!==n.version ? "Changed since import" : prior.range ? "Passage previously imported" : "Previously imported";
      }
      return {handle:session.put({kind:"note",id:n.id,version:n.version,header:headerBinding(n),window:null}),title:n.title,created:n.created,status};
    }),next:cursor ? session.put({kind:"page",before:page.before,cursors:[...page.cursors,cursor]}) : null};
  });
}
function selectedTurns(turns:Turn[]):SelectedTurn[] {
  return turns.map(t=>({actor:t.role==="me"?"me":"them",text:t.text}));
}
export async function selectGranola(handle:string, from?:string) {
  return attempt(async()=>{
    const session=await granolaSession();
    const selected=session.take(handle);
    const selection=session.beginSelection();
    if (Boolean(from)!==(selected.kind==="passage")) throw new GranolaError("Open the full meeting first.");
    const item=selected.kind==="passage" ? selected.pick : selected;
    if (item.kind!=="note") throw new GranolaError("Choose an eligible meeting.");
    const start=from ? instant(from) : null;
    const window=start ? {from:start,to:new Date(Date.parse(start)+300_000).toISOString()} : null;
    const pick={...item,window};
    const note=await selection.reader.note(item.id,item.version);
    if (headerBinding(note)!==item.header) throw new GranolaError("The listed meeting changed. Refresh the meeting list.");
    const people=await listRelationships();
    const today=captureLocalDay(new Date().toISOString(),session.zone);
    const matches=people.filter(p=>matchesAttendee(p,note.other.email,today));
    if (session.expectedPerson && matches.length === 1 && matches[0].id !== session.expectedPerson)
      throw new GranolaError("The attendee belongs to a different person. Choose another meeting.");
    if (matches.length>1) throw new GranolaError("A unique confirmed email match is required. Resolve the conflicting saved addresses.");
    try {
      const turns=await selection.reader.transcript(item.id,window,!!session.model);
      const reviewed=reviewTurns(note,turns,session.zone,window);
      if (reviewed.day>today) throw new GranolaError("The transcript gives a future encounter date. Import withheld.");
      if (matches.length && reviewed.otherName) {
        const name=reviewed.otherName.trim().toLowerCase(), target=matches[0].personLabel.trim().toLowerCase();
        if (name!==target && name!==target.split(/\s+/)[0]) throw new GranolaError("The correspondent name conflicts with the matched relationship. Skip this meeting.");
      }
      const metadata=reviewMetadata(note);
      if (reviewMetadata(await selection.reader.note(item.id,item.version))!==metadata) throw new GranolaError("The meeting metadata changed. Review it again.");
      selection.current();
      const identity=matches.length ? {email:note.other.email} : {email:note.other.email,confirmedName:reviewed.otherName};
      const review:Review={pick,identity,metadata,legacyMetadata:noteBinding(note),digest:reviewed.digest,supportedDay:reviewed.day,days:reviewed.days,
        needsSpeaker:reviewed.needsSpeaker || !matches.length,otherLabel:reviewed.otherLabel,ownerLabel:reviewed.ownerLabel,
        scheduledDay:reviewed.scheduledDay,timedDay:reviewed.timedDay,count:turns.length,title:note.title,until:Math.min(session.until,Date.now()+600_000)};
      if (session.model) {
        // Preflight locally so even a source below the reader's larger limit
        // can be narrowed. A duplicate can still open its old receipt.
        try {
          const day=reviewed.day || today,{binding,omitted}=prepareSelectedRequest(day,selectedTurns(turns));
          review.payload={day,binding,omitted};
        }
        catch(error) {
          if (!(error instanceof SelectionLimit)) throw error;
          review.modelLimit={reason:error.reason,start:turns.find(t=>t.start)?.start?.slice(0,16) ?? ""};
        }
      }
      if (!matches.length) {
        const candidates=eligibleCorrespondents(people,identity,today).filter(p=>!session.expectedPerson || p.id===session.expectedPerson);
        if (!candidates.length) throw new GranolaError("No existing relationship fits the available participant evidence. Skip this meeting.");
        return {kind:"choice",handle:session.put({...review,kind:"choice"}),until:review.until,
          suggested:candidates.length===1 && [candidates[0].personLabel,candidates[0].personLabel.split(/\s+/)[0]].some(label=>label.toLowerCase()===reviewed.otherName.toLowerCase()) ? candidates[0].personLabel : ""};
      }
      return await prepareReview(session,review,matches[0],today,selection.current);
    } catch(error) {
      selection.current();
      if (error instanceof TooLarge) return {kind:"large",handle:session.put({kind:"passage",pick:item}),suggestedStart:note.scheduled?.slice(0,16) ?? ""};
      throw error;
    }
  });
}
type Session=Awaited<ReturnType<typeof granolaSession>>;
type TargetReview=Review & {kind:"review";personId:string;expectedVersion:string;expectedLabel:string};
function offerPermission(session:Session,review:TargetReview,day:string,speaker:boolean):GranolaView {
  const model=session.model;
  if (!model || !session.send) throw new GranolaError("Selected interpretation is unavailable.");
  if (review.modelLimit) return {kind:"large",handle:session.put({kind:"passage",pick:review.pick}),
    suggestedStart:review.modelLimit.start,modelLimit:review.modelLimit.reason};
  if (review.payload?.day!==day) throw new GranolaError("Review the selected meeting again.");
  const {binding,omitted}=review.payload;
  const handle=session.put({...review,offer:{day,speaker,model,budget:selectedBudget,binding}});
  return {kind:"permission",handle,day,person:review.expectedLabel,model,title:review.title,count:review.count,
    omitted,range:review.pick.window,until:review.until,fixture:session.fictional};
}
async function prepareReview(session:Session,review:Review,person:RelationshipRecord,today:string,current:()=>void):Promise<GranolaView> {
  if (session.expectedPerson && person.id !== session.expectedPerson) throw new GranolaError("Review the meeting from the correct person.");
  const target:TargetReview={...review,kind:"review",personId:person.id,expectedLabel:person.personLabel,expectedVersion:relationshipMemoryVersion(person)};
  if (review.supportedDay && !review.needsSpeaker) {
    const prior=await inspectGranolaImport({scope:session.scope,noteId:review.pick.id,version:review.pick.version,
      personId:person.id,...review.identity,metadata:review.metadata,legacyMetadata:review.legacyMetadata,day:review.supportedDay,digest:digest([review.digest,person.id,review.supportedDay,"named-pair"])},today);
    current();
    if (prior.kind==="saved") return saved(prior.person,prior.source);
    if (prior.kind==="overlap") return {kind:"overlap",message:prior.label};
    if (session.model) return offerPermission(session,target,review.supportedDay,false);
  }
  current();
  const handle=session.put(target);
  return {kind:"review",handle,title:review.title,person:person.personLabel,day:review.supportedDay,needsSpeaker:review.needsSpeaker,
    ownerLabel:review.ownerLabel,otherLabel:review.otherLabel,scheduledDay:review.scheduledDay,timedDay:review.timedDay,
    range:review.pick.window,partial:!!review.pick.window,count:review.count,until:review.until};
}
async function personChoices(handle:string) {
  const session=await granolaSession(), review=session.take(handle);
  if (review.kind!=="choice") throw new GranolaError("Review the selected meeting again.");
  const today=captureLocalDay(new Date().toISOString(),session.zone);
  const people=eligibleCorrespondents(await listRelationships(),review.identity,today).filter(p=>!session.expectedPerson || p.id===session.expectedPerson);
  const current=()=>{if (session.take(handle)!==review) throw new GranolaError("This selection was replaced.");};
  current();
  return {session,review,people,today,current};
}
export async function searchGranolaPeople(handle:string,query:string) {
  try {
    if (typeof query!=="string" || query.length>160) throw new GranolaError("Shorten the search.");
    const {people}=await personChoices(handle);
    const matches=people.filter(p=>p.personLabel.toLowerCase().includes(query.trim().toLowerCase()));
    return {ok:true as const,more:matches.length>12,items:matches.slice(0,12).map(p=>({id:p.id,label:p.personLabel,revision:relationshipMemoryVersion(p)}))};
  } catch(error) {return {ok:false as const,message:error instanceof GranolaError ? error.message : "Search could not be completed."};}
}
export async function confirmGranolaPerson(handle:string,id:string,revision:string) {
  return attempt(async()=>{
    const {session,review,people,today,current}=await personChoices(handle);
    const person=people.find(p=>p.id===id && relationshipMemoryVersion(p)===revision);
    if (!person) throw new GranolaError("The selected relationship changed. Search again.");
    return prepareReview(session,review,person,today,current);
  });
}
export async function previewGranolaSpeakers(handle:string) {
  try {
    const session=await granolaSession(), review=session.take(handle);
    if (review.kind!=="review" || !review.needsSpeaker) throw new GranolaError("Open a current speaker review.");
    const {id,version,window}=review.pick;
    const turns=await session.reader.transcript(id,window,!!session.model);
    const note=await session.reader.note(id,version);
    if (session.take(handle)!==review || reviewMetadata(note)!==review.metadata || reviewTurns(note,turns,session.zone,window).digest!==review.digest)
      throw new GranolaError("Meeting details changed. Review the selection again.");
    const excerpt=(role:string)=>Array.from(turns.find(t=>t.role===role)!.text).slice(0,160).join("");
    return {ok:true as const,owner:excerpt("me"),other:excerpt("them"),until:Math.min(review.until,Date.now()+60_000)};
  } catch(error) {return {ok:false as const,message:error instanceof GranolaError ? error.message : "Speaker excerpts are unavailable."};}
}
export async function checkGranolaEncounter(handle:string,chosenDay:string,confirmSpeaker:boolean) {
  return finishReview(handle,chosenDay,confirmSpeaker,false);
}
export async function saveGranola(handle:string, chosenDay:string, confirmSpeaker:boolean, consent:boolean) {
  if (consent!==true) return {kind:"error" as const,message:"Consent is required for interpretation and save."};
  return finishReview(handle,chosenDay,confirmSpeaker,true);
}
async function finishReview(handle:string,chosenDay:string,confirmSpeaker:boolean,save:boolean) {
  return attempt(async()=>{
    const session=await granolaSession(), item=session.take(handle);
    if (save && !session.fictional && !session.model) throw new GranolaError("Personal interpretation and save await separate approval.");
    if (item.kind!=="review" || (item.needsSpeaker && confirmSpeaker!==true)) throw new GranolaError("Confirm the speakers before continuing.");
    const review=item;
    if (save && session.model && (!review.offer || review.offer.day!==chosenDay || review.offer.model!==session.model ||
        (review.needsSpeaker && !review.offer.speaker))) throw new GranolaError("Check the encounter before granting permission.");
    const today=captureLocalDay(new Date().toISOString(),session.zone);
    const day=reviewedDay(review.supportedDay,chosenDay,today,review.days);
    const {id,version,window}=review.pick;
    const expectedMetadata=review.metadata;
    const checkReview=()=>{if (session.take(handle)!==review) throw new GranolaError("This selection was replaced. Review again.");};
    async function verifyMetadata() {
      try {
        const note=await session.reader.note(id,version);
        if (reviewMetadata(note)!==expectedMetadata) throw new GranolaError("The meeting metadata changed. Review it again.");
        checkReview();
        return note;
      } catch(error) {session.forget(handle);throw error;}
    }
    const note=await verifyMetadata();
    const speakerReview=review.needsSpeaker ? "confirmed-pair" as const : "named-pair" as const;
    const sourceBinding={range:window,speakerReview,url:note.url,
      ...(review.supportedDay ? {} : {encounterDateReview:"owner-confirmed" as const})};
    const input={scope:session.scope,noteId:id,version,personId:review.personId,...review.identity,day,metadata:review.metadata,legacyMetadata:review.legacyMetadata,
      digest:digest([review.digest,review.personId,day,speakerReview])};
    const prior=await inspectGranolaImport(input,today);
    checkReview();
    if (prior.person.personLabel!==review.expectedLabel) throw new GranolaError("The selected person changed. Reopen the meeting.");
    if (prior.kind==="saved") return saved(prior.person,prior.source);
    if (prior.kind==="overlap") return {kind:"overlap",message:prior.label};
    if (relationshipMemoryVersion(prior.person)!==review.expectedVersion) throw new GranolaError("The saved relationship changed. Open the meeting again.");
    async function readReviewedTurns(permission?:object) {
      const turns=await session.reader.withSignal(session.signal,checkReview).transcript(id,window,!!session.model);
      const fresh=await verifyMetadata();
      try {
        const checked=reviewTurns(fresh,turns,session.zone,window);
        if (checked.digest!==review.digest) throw new GranolaError("The reviewed source changed. Open a fresh review.");
        const prepared=session.model && !review.modelLimit ? prepareSelectedRequest(day,selectedTurns(turns)) : undefined;
        if (permission && prepared) checkSelectedPayload(permission,prepared.binding);
        return {checked,turns,prepared};
      } catch(error) {session.forget(handle);throw error;}
    }
    if (!save) {
      if (!session.model) return {kind:"checked",message:"No earlier encounter found for this person and day."};
      if (!review.modelLimit && review.payload?.day!==day) {
        const {prepared}=await readReviewedTurns();
        if (!prepared) throw new GranolaError("Review the selected meeting again.");
        return offerPermission(session,{...review,payload:{day,binding:prepared.binding,omitted:prepared.omitted}},day,confirmSpeaker);
      }
      return offerPermission(session,review,day,confirmSpeaker);
    }
    async function interpretAndCommit(permission?:object) {
      const {turns,checked,prepared}=await readReviewedTurns(permission);
      // A different session may have finished between the first inspection and
      // the exclusive model lease. Recheck before disclosing or spending.
      if (permission) {
        const latest=await inspectGranolaImport(input,today);
        checkReview();
        if (latest.kind==="saved") return {person:latest.person,source:latest.source};
        if (latest.kind==="overlap" || relationshipMemoryVersion(latest.person)!==review.expectedVersion)
          throw new GranolaError("The earlier encounter or relationship changed. Review it again.");
      }
      checkReview();
      let local;
      if (permission) {
        if (!prepared || !session.send) throw new GranolaError("No approved interpreter is available.");
        authorizeSelectedTransfer(permission,prepared.binding);
        local=await interpretPreparedSelection(prepared,prior.person.personLabel,session.send,session.signal)
          .catch(()=>{throw new GranolaError("Interpretation did not complete within the approved limits. Nothing was saved. Review the meeting or a shorter passage before trying again.");});
      } else local=extractAttributedTurns(checked.text);
      checkReview();
      const {extraction}=local;
      const candidates=(window || !review.supportedDay ? [] : commitmentCompletionCandidates(prior.person,day)).map(({token,loop,latestPromiseDay,historyItem})=>({
        token,commitment:loop.commitment,owner:loop.owner,latestPromiseDay,withdrawn:!!historyItem}));
      const completionText=prepared ? prepared.turns.map(t=>(t.actor==="me"?"Me: ":"Them: ")+t.text).join("\n") : checked.text;
      extraction.completedCommitmentTokens=reviewedMeetingCompletionTokens(completionText,prior.person.personLabel,day,candidates);
      const source:RelationshipSource={id:"granola:"+randomUUID(),source:"transcript",label:"Granola conversation",observedAt:day,
        ownerObservations:local.owner,granola:{scope:session.scope,noteId:id,version,...sourceBinding,digest:input.digest,relationshipId:prior.person.id,
          ...(review.identity.confirmedName===undefined ? {} : {correspondentReview:"owner-confirmed" as const}),
          observations:{metadata:review.metadata,threads:[],promises:[]},importedAt:new Date().toISOString(),spans:review.identity.confirmedName!==undefined ? [] : evidenceSpans(turns,extraction.durableFacts,
            "factTurnIndices" in local ? local.factTurnIndices as number[] : undefined)}};
      const committed=await commitGranolaImport(input,source,extraction,today,review.expectedVersion,checkReview,
        permission ? ()=>readReviewedTurns(permission) : verifyMetadata,permission);
      return committed;
    }
    const result=await session.commitOnce(handle,input.digest,async()=>{
      if (!session.model) return interpretAndCommit();
      if (!session.send) throw new GranolaError("No approved interpreter is available.");
      try {
        return await withSelectedPermission(handle,input,review.expectedVersion,sourceBinding,interpretAndCommit);
      } catch(error) {
        // Never replay an uncertain charge or write from the same offer.
        session.forget(handle);
        throw error;
      }
    });
    revalidatePath("/","layout");
    const current=await inspectGranolaImport(input,today);
    session.check();
    if (current.kind!=="saved" || current.source.id!==result.source.id) throw new GranolaError("The saved meeting changed. Reopen its history.");
    return saved(current.person,current.source);
  },true);
}
export async function leaveGranolaReview(challenge:string) {
  const session=await granolaSession();
  if (session.challenge===challenge) session.beginSelection();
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
    if (!r.observations || ![reviewMetadata(note),noteBinding(note)].includes(r.observations.metadata)) throw new GranolaError("The original speaker and attendee binding cannot be verified.");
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
    const finalNote=await session.reader.note(r.noteId,r.version);
    if (reviewMetadata(finalNote)!==reviewMetadata(note)) throw new GranolaError("The meeting changed during the passage check.");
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

"use server";
import {randomUUID} from "node:crypto";
import {captureLocalDay} from "@/lib/capture-calendar";
import {inspectGranolaImport,listRelationships} from "@/lib/relationship-store";
import {matchesAttendee,noteBinding,inspectAttribution} from "@/lib/granola/meeting";
import {GranolaError,TooLarge,validDay} from "@/lib/granola/reader";
import {headerBinding,openPilotSession,pilotSession,closePilotSession} from "@/lib/granola/pilot-session";

function failure(error:unknown) {
  const message=error instanceof TooLarge ? "The meeting exceeds the pilot limits. This attempt ended." :
    error instanceof GranolaError ? error.message : "The read-only pilot could not complete this request.";
  return {ok:false as const,message};
}
export async function startPilot() {
  try {return {ok:true as const,...await openPilotSession()};} catch(error) {return failure(error);}
}
export async function listPilot(challenge:string,before:string,next="") {
  try {
    const {state,config,reader,check,close}=await pilotSession(challenge);
    const first=state.phase==="ready" && next==="";
    const more=state.phase==="listed" && !!next && state.next===next && state.before===before;
    if ((!first && !more) || typeof before!=="string" || (before!=="" && !validDay(before))) throw new GranolaError("Choose a current list page and a valid creation-date cutoff.");
    state.phase="listing";
    try {
      if (first) await config.reserve();
      check();
      const page=await reader.list(before,first ? [] : [state.cursor]);
      check();
      state.choices.clear();
      const items=page.items.map(note=>{
        const handle=randomUUID();
        state.choices.set(handle,{id:note.id,version:note.version,header:headerBinding(note)});
        return {handle,title:note.title,created:note.created.slice(0,10)};
      });
      state.before=before;
      state.cursor=first ? page.cursor ?? "" : "";
      state.next=state.cursor ? randomUUID() : "";
      state.phase="listed";
      return {ok:true as const,items,next:state.next,until:state.until};
    } catch(error) {close();throw error;}
  } catch(error) {return failure(error);}
}
export async function previewPilot(challenge:string,handle:string,permitted:boolean,includeExcerpt:boolean) {
  try {
    const {state,config,reader,check,close}=await pilotSession(challenge);
    const pick=state.choices.get(handle);
    if (state.phase!=="listed" || !pick || permitted!==true || typeof includeExcerpt!=="boolean")
      throw new GranolaError("Choose a listed meeting and confirm permission before reading it.");
    // Consume synchronously before the first body request, including across concurrent clicks.
    state.phase="reading";
    state.choices.clear();
    try {
      const note=await reader.note(pick.id,pick.version);
      if (headerBinding(note)!==pick.header) throw new GranolaError("The selected header changed. This attempt ended.");
      const today=captureLocalDay(new Date().toISOString(),config.zone);
      const matches=(await listRelationships()).filter(p=>matchesAttendee(p,note.other.email,today));
      if (matches.length!==1) throw new GranolaError("The attendee does not uniquely match a confirmed existing relationship. No transcript was requested.");
      const person=matches[0];
      const turns=await reader.transcript(pick.id,null);
      const roles=inspectAttribution(note,turns,config.zone,null);
      const timeDays=new Set(turns.flatMap(t=>[t.start,t.end].flatMap(time=>time?[captureLocalDay(time,config.zone)]:[])));
      const day=roles.day && roles.day<=today && timeDays.size===1 && turns.every(t=>t.start) ? roles.day : "";
      const finalNote=await reader.note(pick.id,pick.version);
      if (headerBinding(finalNote)!==pick.header || noteBinding(finalNote)!==noteBinding(note)) throw new GranolaError("Meeting metadata changed during the selected read.");
      let duplicate="Encounter day uncertain; duplicate status unavailable.";
      if (day) {
        const prior=await inspectGranolaImport({scope:config.scope,noteId:pick.id,version:pick.version,personId:person.id,email:note.other.email,day,digest:""},today);
        duplicate=prior.kind==="ready" ? "No same-day capture or previous import found." : "A previous import or possible saved encounter exists.";
      }
      const current=(await listRelationships()).filter(p=>matchesAttendee(p,note.other.email,today));
      if (current.length!==1 || current[0].id!==person.id || current[0].personLabel!==person.personLabel) throw new GranolaError("The relationship match changed during the selected read.");
      check();
      const sample=includeExcerpt ? turns.find(t=>t.role==="them") : undefined;
      const excerpt=sample ? {label:sample.label || sample.name,text:Array.from(sample.text).slice(0,160).join(""),clipped:Array.from(sample.text).length>160} : null;
      return {ok:true as const,until:Math.min(state.until,Date.now()+60_000),title:note.title,day,zone:config.zone,person:person.personLabel,
        attendee:note.other.email,ownerLabel:roles.ownerLabel,otherLabel:roles.otherLabel,uncertain:roles.needsSpeaker,count:turns.length,
        timed:turns.filter(t=>t.start && t.end).length,hasLink:!!note.url,duplicate,excerpt};
    } finally {close();}
  } catch(error) {return failure(error);}
}
export async function closePilot(challenge?:string) {await closePilotSession(challenge);}

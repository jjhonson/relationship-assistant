import { createHash } from "node:crypto";
import { latestContactAssertions } from "../contact-assertions";
import { captureLocalDay } from "../capture-calendar";
import { extractAttributedTurns } from "../meeting-observations";
import type { RelationshipRecord } from "../relationship-record";
import { GranolaError, validDay, type Note, type Turn, type Window } from "./reader";
import type { GranolaSpan } from "./types";

export const digest = (value:unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export function matchesAttendee(person:RelationshipRecord,email:string,today:string) {
  const assertion = latestContactAssertions(person,today).get("Email");
  if (assertion) return assertion.contactAssertion.value.trim().toLowerCase() === email;
  return person.identities?.some(i=>i.confirmed && i.kind==="email" && i.value.trim().toLowerCase()===email);
}
export const noteBinding = (n:Note) => digest([n.id,n.version,n.owner,n.other,n.scheduled,n.url]);
export function inspectAttribution(note:Note, turns:Turn[], zone:string, window:Window|null) {
  const names = (s:string)=>s.trim().toLowerCase();
  let needsSpeaker = window !== null;
  const labels = {me:new Set<string>(),them:new Set<string>()};
  for (const t of turns) {
    const who = t.role === "me" && t.source === "microphone" ? "me" : t.role === "them" && t.source === "speaker" ? "them" : null;
    if (!who) throw new GranolaError("These speaker channels cannot establish a one-to-one conversation.");
    const expected = who === "me" ? note.owner.name : note.other.name;
    if (t.name && (!expected || names(t.name)!==names(expected))) throw new GranolaError("Speaker names conflict with the participants. Import withheld.");
    if (!t.name && !t.label) throw new GranolaError("An unnamed audio channel cannot identify a speaker.");
    if (!t.name) needsSpeaker = true;
    if (note.owner.name && names(note.owner.name) === names(note.other.name)) needsSpeaker = true;
    labels[who].add(t.label || t.name);
  }
  if (labels.me.size !== 1 || labels.them.size !== 1 || [...labels.me][0] === [...labels.them][0])
    throw new GranolaError("Two distinct, consistent speakers are required. Import withheld.");
  const dates = new Set(turns.flatMap(t=>t.start ? [captureLocalDay(t.start,zone)] : []));
  const timedDay = dates.size===1 ? [...dates][0] : "";
  const scheduledDay = note.scheduled ? captureLocalDay(note.scheduled,zone) : "";
  const day = timedDay && (!scheduledDay || timedDay===scheduledDay) ? timedDay : "";
  return {day,scheduledDay,timedDay,needsSpeaker,ownerLabel:[...labels.me][0],otherLabel:[...labels.them][0]};
}
export function reviewTurns(note:Note, turns:Turn[], zone:string, window:Window|null) {
  const attribution=inspectAttribution(note,turns,zone,window);
  // Collapse line breaks within the provider's attributed turn so embedded
  // speaker/header lines cannot acquire a different actor in the interpreter.
  const text = turns.map(t=>(t.role==="me" ? "Me: " : "Them: ")+t.text.replace(/\s+/gu," ").trim()).join("\n");
  if (text.length>80_000) throw new GranolaError("Choose a smaller passage.");
  return {text,...attribution,
    digest:digest([noteBinding(note),zone,window,turns])};
}
export function reviewedDay(supported:string, chosen:string, today:string) {
  if ((supported && chosen!==supported) || !validDay(chosen) || chosen>today)
    throw new GranolaError("Confirm the actual past encounter date.");
  return chosen;
}
export const factKey = (fact:{category:string;label:string;value:string})=>digest([fact.category,fact.label,fact.value]);
export function evidenceSpans(turns:Turn[], kept:{category:string;label:string;value:string}[]):GranolaSpan[] {
  const wanted = new Set(kept.map(factKey)), result:GranolaSpan[]=[];
  for (const t of turns) {
    if (t.role!=="them" || !t.start || !t.end || t.start>=t.end || Date.parse(t.end)-Date.parse(t.start)>60_000 ||
        t.text.length>600 || turns.some(o=>o!==t && (!o.start || !o.end || (o.start<t.end! && o.end>t.start!)))) continue;
    for (const fact of extractAttributedTurns("Them: "+t.text.replace(/\s+/gu," ").trim()).extraction.durableFacts) {
      const claim=factKey(fact);
      if (wanted.delete(claim)) result.push({from:t.start,to:t.end,turn:digest(t),claim});
      if (result.length===8) return result;
    }
  }
  return result;
}

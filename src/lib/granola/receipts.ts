import { isCaptureForRelationship, type CaptureEvent } from "../capture";
import type { RelationshipRecord, RelationshipSource } from "../relationship-record";
import type { ConnectionJourney } from "../connection-journey";
import { latestContactAssertions } from "../contact-assertions";
import { matchesAttendee } from "./meeting";
import { GranolaError } from "./reader";

export type Correspondent = {email:string; confirmedName?:string};
const normalize = (s:string) => s.trim().toLowerCase();
export function eligibleCorrespondents(records:RelationshipRecord[], identity:Correspondent, today:string) {
  const exact = records.filter(p=>matchesAttendee(p,identity.email,today));
  const confirmedName=identity.confirmedName;
  if (confirmedName===undefined) return exact;
  if (exact.length) throw new GranolaError("The attendee email now matches a saved relationship. Review the selection again.");
  const hint=normalize(confirmedName);
  const named=records.filter(p=>{
    const name=normalize(p.personLabel);
    return hint===name || hint===name.split(/\s+/)[0];
  });
  // An unfamiliar single name or generic diarization label alone cannot rule out a nickname.
  // A different full name, or evidence that matches another known person, limits the choice.
  const candidates=named.length || (/\s/.test(hint) && !/^speaker \d+$/i.test(hint)) ? named : records;
  return candidates.filter(p=>{
    // A known, different address is contradictory. Never update a contact to make it fit.
    return !identity.email || (!p.identities?.some(i=>i.confirmed && i.kind==="email") &&
      !latestContactAssertions(p,today).get("Email"));
  });
}
export type ImportIdentity = {scope:string; noteId:string; version:string; personId:string; day:string; digest:string; metadata?:string; legacyMetadata?:string} & Correspondent;
export function inspectImport(store:{relationships:RelationshipRecord[];captures:CaptureEvent[];connectionJourneys:ConnectionJourney[]}, input:ImportIdentity,today:string) {
  const people=eligibleCorrespondents(store.relationships,input,today);
  const person=people.find(p=>p.id===input.personId);
  if (!person || (input.confirmedName===undefined && people.length!==1)) throw new GranolaError("The confirmed relationship match is missing, ambiguous or changed.");
  for (const record of store.relationships) {
    const source=record.sources.find(s=>s.granola?.scope===input.scope && s.granola.noteId===input.noteId);
    if (!source) continue;
    const receipt=source.granola!;
    const binding=receipt.observations?.metadata;
    const sameMetadata=!binding || binding===input.metadata || binding===input.legacyMetadata;
    if (record.id===person.id && sameMetadata && receipt.version===input.version && receipt.digest===input.digest &&
        (receipt.correspondentReview==="owner-confirmed")===(input.confirmedName!==undefined) && source.observedAt===input.day)
      return {kind:"saved" as const,person,source};
    return {kind:"overlap" as const,person,label:"A different version, selection, speaker decision or person is already linked to this meeting."};
  }
  const previous=person.sources.find(s=>s.observedAt===input.day && (s.source==="transcript" || s.id.startsWith("pasted:") || s.id.startsWith("connection-event:")));
  const capture=store.captures.find(c=>c.reportedInteractionAt===input.day && isCaptureForRelationship(c,person.id));
  const journey=store.connectionJourneys.some(j=>j.relationshipId===person.id && j.events.some(e=>e.kind==="interaction_occurred" && e.happenedOn===input.day));
  if (previous || capture || journey) return {kind:"overlap" as const,person,label:
    "Possible earlier encounter on "+input.day+" · "+(previous?.label ?? (capture?"Your saved capture":"Your interaction journal"))};
  return {kind:"ready" as const,person};
}
export function granolaReceiptFor(people:RelationshipRecord[], scope:string, note:string) {
  for (const person of people) {
    const source:RelationshipSource|undefined=person.sources.find(s=>s.granola?.scope===scope && s.granola.noteId===note);
    if (source) return {person,source};
  }
}

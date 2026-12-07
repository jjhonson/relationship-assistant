import { isCaptureForRelationship, type CaptureEvent } from "../capture";
import type { RelationshipRecord, RelationshipSource } from "../relationship-record";
import type { ConnectionJourney } from "../connection-journey";
import { matchesAttendee } from "./meeting";
import { GranolaError } from "./reader";

export type ImportIdentity = {scope:string; noteId:string; version:string; personId:string; email:string; day:string; digest:string};
export function inspectImport(store:{relationships:RelationshipRecord[];captures:CaptureEvent[];connectionJourneys:ConnectionJourney[]}, input:ImportIdentity,today:string) {
  const people=store.relationships.filter(p=>matchesAttendee(p,input.email,today));
  if (people.length!==1 || people[0].id!==input.personId) throw new GranolaError("The confirmed relationship match is missing, ambiguous or changed.");
  const person=people[0];
  for (const record of store.relationships) {
    const source=record.sources.find(s=>s.granola?.scope===input.scope && s.granola.noteId===input.noteId);
    if (!source) continue;
    if (record.id===person.id && source.granola!.version===input.version && source.granola!.digest===input.digest && source.observedAt===input.day)
      return {kind:"saved" as const,person,source};
    return {kind:"overlap" as const,person,label:"A different version, selection, speaker decision or person is already linked to this meeting."};
  }
  const previous=person.sources.find(s=>s.observedAt===input.day && (s.granola ? s.granola.scope!==input.scope :
    (s.source==="transcript" || s.id.startsWith("pasted:") || s.id.startsWith("connection-event:"))));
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

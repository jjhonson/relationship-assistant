import { eligiblePlanDay, selectPlanConnection } from "./connected-plan";
import { connectionDigest, type JudgmentPerson } from "./connection-judgment";
import { validPastDate } from "./connection-journey";
import { factKey } from "./granola/meeting";
import { supportsClaim, type EvidenceSource } from "./source-observations";
import type { PersonalMoment } from "./personal-moment";
import type { DurableRelationshipFact, RelationshipRecord, RelationshipSource } from "./relationship-record";

export type ObservationRef = { personId:string; sourceId:string; factId:string };
export type EvaluationSelection = { momentId:string; day:string; observations:ObservationRef[] };
export type EvaluationDocument = { version:number; moments?:PersonalMoment[]; relationships:RelationshipRecord[] };
const unavailable = () => Error("Selected material changed or is unavailable.");

export function parseObservationLink(input:string):ObservationRef {
  if (!input || input.length > 1800) throw unavailable();
  const url = new URL(input, "http://localhost:3001");
  const match = /^\/relationships\/([^/]+)$/.exec(url.pathname);
  const source = url.searchParams.get("evidence"), claim = url.searchParams.get("claim");
  if (url.origin !== "http://localhost:3001" || url.username || url.password || !match ||
      url.searchParams.size !== 2 || !source || !claim?.startsWith("fact:") || claim.length === 5) throw unavailable();
  return {personId:decodeURIComponent(match[1]), sourceId:source, factId:claim.slice(5)};
}

function exactlyOne<T>(rows:T[]) {
  if (rows.length !== 1) throw unavailable();
  return rows[0];
}
const identity = (name:string) => name.trim().normalize("NFKC").toLowerCase();
function resolveObservation(people:RelationshipRecord[], ref:ObservationRef, today:string) {
  const person = exactlyOne(people.filter(p => p.id === ref.personId));
  if (person.disposition !== "Relationship worth managing" || person.personLabelAuthority === "inferred-unverified" ||
      people.some(p => p !== person && identity(p.personLabel) === identity(person.personLabel))) throw unavailable();
  const source = exactlyOne(person.sources.filter(s => s.id === ref.sourceId));
  const fact = exactlyOne(person.durableFacts.filter(f => f.id === ref.factId));
  const selected = scopedSource(person.id,source,fact,today);
  if (!selected) throw unavailable();
  return {person,source:selected,fact};
}

function scopedSource(personId:string, source:RelationshipSource, fact:DurableRelationshipFact, today:string) {
  if (fact.sourceIds.length !== 1 || source.speakerAttribution || source.uncertainInteractionDate ||
      source.assumedMeetingYear || !validPastDate(source.observedAt,today) || !supportsClaim(fact,source,new Map([[source.id,source]]))) return null;
  // Only the approved snapshot statement enters retrieval. Sibling facts, topics,
  // references, owner observations and source bodies never enter the judgment.
  const selected:EvidenceSource = {id:source.id, label:source.label, source:source.source, observedAt:source.observedAt};
  if (source.source === "manual" && source.id.startsWith("pasted:") && source.pastedObservations) {
    selected.pastedObservations = {facts:[{category:fact.category,label:fact.label,value:fact.value}],topics:[]};
  } else if (source.source === "transcript" && source.granola?.relationshipId === personId &&
      source.granola.spans.some(span => span.factId === fact.id && span.claim === factKey(fact))) {
    selected.granola = {relationshipId:personId, spans:source.granola.spans.filter(span =>
      span.factId === fact.id && span.claim === factKey(fact))};
  } else return null;
  return selected;
}

// Only expose copyable links on the already-open selected source receipt.
export function evaluationFactsAtSource(person:RelationshipRecord, sourceId:string, today:string) {
  if (person.disposition !== "Relationship worth managing" || person.personLabelAuthority === "inferred-unverified") return [];
  const sources = person.sources.filter(s=>s.id === sourceId);
  if (sources.length !== 1) return [];
  return person.durableFacts.filter(fact=>fact.sourceIds.includes(sourceId) && scopedSource(person.id,sources[0],fact,today));
}

export function selectedEvaluation(document:EvaluationDocument, selection:EvaluationSelection, today:string) {
  if (document.version !== 1 || !eligiblePlanDay(selection.day,today) || selection.observations.length < 1 ||
      selection.observations.length > 2) throw unavailable();
  const original = exactlyOne((document.moments ?? []).filter(m => m.id === selection.momentId));
  if (original.selectedEvent || original.submissionDigest?.startsWith("calendar-grant:") ||
      !original.description.trim() || original.description.length > 140) throw unavailable();
  const rows = selection.observations.map(ref => resolveObservation(document.relationships,ref,today));
  if (rows.length === 2 && rows[0].person.id === rows[1].person.id && rows[0].fact.id === rows[1].fact.id) throw unavailable();
  const people = new Map<string,JudgmentPerson>();
  for (const {person,source,fact} of rows) {
    const entry = people.get(person.id) ?? {id:person.id, personLabel:person.personLabel,
      personLabelAuthority:person.personLabelAuthority, disposition:person.disposition, sources:[], durableFacts:[]};
    entry.durableFacts.push(fact);
    const existing = entry.sources.find(s => s.id === source.id);
    if (!existing) entry.sources.push(source);
    else if (existing.pastedObservations && source.pastedObservations) existing.pastedObservations.facts.push(...source.pastedObservations.facts);
    else if (existing.granola && source.granola) existing.granola.spans.push(...source.granola.spans);
    people.set(person.id,entry);
  }
  const review = {plan:original.description, day:selection.day, observations:rows.map(({person,source,fact}) =>
    ({person:person.personLabel, source:source.label, day:source.observedAt, value:fact.value}))};
  // Ephemeral input only. Never attach Home permission or feedback to the saved Moment.
  const moment = {id:original.id, description:original.description, createdAt:original.createdAt, homePlan:{day:selection.day}};
  return {review, basis:connectionDigest([selection,review]), assess:() => selectPlanConnection([moment],[...people.values()],today).item};
}

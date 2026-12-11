import { datedSourceTopics } from "./message-exchange";
import type { ActiveRelationshipThread, DurableRelationshipFact, RelationshipRecord, RelationshipSource } from "./relationship-record";

export type EvidenceSource = Omit<RelationshipSource,"granola"> & {
  granola?:Pick<NonNullable<RelationshipSource["granola"]>,"relationshipId"|"spans"|"observations">;
};

type Claim = ActiveRelationshipThread | DurableRelationshipFact;

/** An aggregate can supply its latest wording only when that day's source is
 * identifiable. A dated snapshot can independently support the same wording. */
export function supportsClaim(item: Claim, source: EvidenceSource, known: ReadonlyMap<string, EvidenceSource>) {
  if (item.lastObservedAt !== source.observedAt || !item.sourceIds.includes(source.id)) return false;
  if ("topic" in item) {
    const topics = source.pastedObservations?.topics ?? source.messageExchange?.topics ?? source.granola?.observations?.threads;
    if (topics) return topics.some(t => t.topic === item.topic && t.state === item.state);
  } else if (source.pastedObservations) {
    return source.pastedObservations.facts.some(f => f.category === item.category && f.label === item.label && f.value === item.value);
  }
  return item.sourceIds.every(id => id === source.id || (known.has(id) && known.get(id)!.observedAt !== source.observedAt));
}

export function sourceObservations(record: RelationshipRecord, source: RelationshipSource,
  known = new Map(record.sources.map(s => [s.id, s]))) {
  const linkedThreads = record.activeThreads.filter(t => t.sourceIds.includes(source.id));
  const linkedFacts = record.durableFacts.filter(f => f.sourceIds.includes(source.id));
  const threads = linkedThreads.filter(t => supportsClaim(t, source, known));
  const facts = linkedFacts.filter(f => supportsClaim(f, source, known));
  const snapshot = source.pastedObservations;
  const topics = snapshot?.topics ?? datedSourceTopics(source);
  const unavailable = !!snapshot?.limited || (!snapshot && !source.messageExchange && !source.granola?.observations &&
    linkedThreads.length > threads.length) || (!snapshot && linkedFacts.length > facts.length);
  return {threads, facts, topics, snapshotFacts:snapshot?.facts ?? [], unavailable};
}

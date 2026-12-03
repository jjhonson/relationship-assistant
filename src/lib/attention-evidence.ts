import type { RelationshipRecord } from "./relationship-record";
import { homeInteractionDate, type HomeOpportunity } from "./home-view";

export function savedEvidenceHref(personId: string, sourceId: string) {
  return "/relationships/" + encodeURIComponent(personId) + "?evidence=" + encodeURIComponent(sourceId) + "#saved-evidence";
}

export function homeAttentionReason(item: HomeOpportunity): string {
  if (item.kind === "cadence") return item.context + " This is an optional suggestion, not an obligation.";
  const first = [...item.evidence].filter(source=>source.observedAt)
    .sort((a,b)=>a.observedAt.localeCompare(b.observedAt))[0];
  return (first ? first.label + " · " + homeInteractionDate(first.observedAt) + ". " : "") +
    "I recorded this as something you agreed to do: " + item.topic +
    ". It is still in my saved commitments; later activity may not yet be reflected. Saved interpretation, not a quotation.";
}

/** Only exact linked observations; never reconstruct original dialogue or attribute
 * a current changed fact to an earlier linked source. */
export function inspectSavedEvidence(record: RelationshipRecord, id: string) {
  const source = record.sources.find(item => item.id === id);
  if (!source) return null;
  const details = [
    ...record.openLoops.filter(loop => loop.sourceIds.includes(id)).map(loop => ({
      label: "Current recorded commitment · " + loop.owner + " · " + loop.status, value: loop.commitment,
    })),
    ...(record.actionableMemoryFeedback ?? []).filter(item => item.sourceIds.includes(id)).map(item => ({
      label: "Reviewed memory · " + item.disposition, value: item.originalText,
    })),
    ...record.activeThreads.filter(item => item.sourceIds.includes(id) && item.lastObservedAt === source.observedAt)
      .map(item => ({label:item.topic, value:item.state})),
    ...record.durableFacts.filter(item => item.sourceIds.includes(id) && item.lastObservedAt === source.observedAt)
      .map(item => ({label:item.label, value:item.value})),
    ...(source.gmailImport?.deferredFacts ?? []).map(item => ({label:"Deferred observation · " + item.label,value:item.value})),
  ];
  const unique = [...new Map(details.map(item => [JSON.stringify([item.label,item.value]),item])).values()];
  return { id: source.id, label: source.label, day: source.observedAt,
    assumedYear: !!source.assumedMeetingYear, details: unique,
    captureId: source.id.startsWith("capture:") ? source.id.slice("capture:".length) : null };
}

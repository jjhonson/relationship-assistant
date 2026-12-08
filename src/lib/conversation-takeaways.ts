import { sourceObservations } from "./source-observations";
import { datedPlanWording } from "./conversation-plans";
import { extractionFragment } from "./portrait-selection";
import { relationshipVoice } from "./relationship-wording";
import { promiseActor } from "./commitment-evidence";
import { isConditionalIntention, isRoutineCourtesy } from "./contact-normalization";
import type { RelationshipRecord, RelationshipSource } from "./relationship-record";

type Insight = {label: string; value: string};
const key = (text: string) => text.trim().replace(/\s+/g, " ").toLowerCase();

/** Read the committed source, including corrections and withdrawn promises.
 * A previous snapshot is optional and only used to omit unchanged material. */
export function conversationTakeaways(record: RelationshipRecord, source: RelationshipSource, before?: RelationshipRecord): Insight[] {
  if (!record.sources.some(s => s.id === source.id) || source.speakerAttribution || source.uncertainInteractionDate) return [];
  const observations = sourceObservations(record, source);
  const threads = observations.threads.filter(t =>
    !before?.activeThreads.some(old => old.id === t.id && key(old.state) === key(t.state)))
    .map(t => ({label: t.topic, value: t.state}));
  const promises = record.openLoops.flatMap(loop => {
    const actor = promiseActor(loop.owner,record.personLabel);
    if (!actor || loop.status === "Unclear" || !loop.sourceIds.includes(source.id) ||
        isConditionalIntention(loop.commitment) || isRoutineCourtesy(loop.commitment) ||
        before?.openLoops.some(old => old.owner === loop.owner && old.commitment === loop.commitment && old.status === loop.status)) return [];
    return [{label: actor === "user" ? "Your promise" : record.personLabel + "’s promise", value: loop.commitment}];
  });
  for (const t of observations.topics) {
    if (source.pastedObservations && before?.activeThreads.some(old => key(old.topic) === key(t.topic) && key(old.state) === key(t.state))) continue;
    threads.push({label:t.topic,value:t.state});
  }
  for (const p of source.granola?.observations?.promises ?? []) promises.push({
    label:promiseActor(p.owner,record.personLabel) === "user" ? "Your promise" : record.personLabel + "’s promise",value:p.commitment});
  const fulfilled = (record.actionableMemoryFeedback ?? []).filter(f => f.completionEvidence?.sourceId === source.id)
    .map(f => ({label: "Later evidence suggests fulfillment", value: f.originalText}));
  const yours = (source.ownerObservations ?? []).map(o => ({label: "Your " + o.kind.toLowerCase(), value: o.value}));
  const facts = [...observations.facts, ...observations.snapshotFacts].filter(f => !extractionFragment(f.label,f.value,f.category) &&
    !before?.durableFacts.some(old => old.category === f.category && key(old.label) === key(f.label) && key(old.value) === key(f.value)))
    .sort((a,b) => Number(b.category === "Family") - Number(a.category === "Family"))
    .map(f => ({label: f.label, value: f.value}));
  const wording = relationshipVoice(record);
  const groups = [threads, fulfilled, promises, facts, yours];
  const seen = new Set<string>();
  const result: Insight[] = [];
  for (let i = 0; groups.some(g => g.length > i) && result.length < 5; i++) {
    for (const group of groups) {
      const item = group[i];
      if (!item || !item.value.trim() || seen.has(key(item.label + " " + item.value))) continue;
      seen.add(key(item.label + " " + item.value));
      result.push({label:wording(item.label),value:wording(group===threads ? datedPlanWording(item.value) : item.value,group === yours)});
      if (result.length === 5) break;
    }
  }
  return result;
}

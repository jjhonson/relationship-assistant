import {applyObservedCommitmentCompletions, type InteractionExtraction, type RelationshipRecord, type RelationshipSource} from "../relationship-record";
import {isConditionalIntention, isRoutineCourtesy} from "../contact-normalization";
import {promiseActor} from "../commitment-evidence";
import {factKey} from "./meeting";
import {GranolaError} from "./reader";

export function retainGranolaObservations(record: RelationshipRecord, source: RelationshipSource, extraction: InteractionExtraction, now = new Date()) {
  const observations = source.granola?.observations;
  if (!observations || record.sources.some(s => s.id === source.id)) throw new GranolaError("This meeting needs a fresh review.");
  const short = (value:string) => value.trim().length > 0 && value.length <= 500;
  const facts = new Map<string, RelationshipRecord["durableFacts"][number]>();
  for (const {category,label,value} of extraction.durableFacts) {
    const key = factKey({category,label,value});
    if (facts.has(key) || !short(label) || !short(value)) continue;
    facts.set(key,{id:source.id + ":fact:" + facts.size, category,label,value,sourceIds:[source.id],
      firstObservedAt:source.observedAt,lastObservedAt:source.observedAt});
  }
  const threads = extraction.activeThreads.filter(t => short(t.topic) && short(t.state)).map(({topic,state})=>({topic,state}));
  const promises = extraction.openLoops.filter(p => short(p.commitment) && short(p.owner) && promiseActor(p.owner,record.personLabel) &&
    p.status !== "Unclear" && !isConditionalIntention(p.commitment) && !isRoutineCourtesy(p.commitment)).map(({commitment,owner})=>({commitment,owner}));
  if (facts.size > 40 || threads.length > 20 || promises.length > 20) throw new GranolaError("Too many observations to retain safely. Review a smaller selection.");
  const retained = {...source,granola:{...source.granola!,spans:source.granola!.spans.flatMap(s=>{
    const fact=facts.get(s.claim);return fact ? [{...s,factId:fact.id}] : [];
  }),observations:{...observations,threads,promises}}};
  // Keep dated statements separate from mutable current thread state and active reminders.
  const next = applyObservedCommitmentCompletions(record,extraction,source,now);
  return {...next,updatedAt:now.toISOString(),gmailBaselineContactDay:record.gmailBaselineContactDay !== undefined ? record.gmailBaselineContactDay :
    record.sources.some(s=>s.gmailImport) ? null : record.lastInteractionAt,
    lastInteractionAt:record.lastInteractionAt && record.lastInteractionAt > source.observedAt ? record.lastInteractionAt : source.observedAt,
    sources:[...record.sources,retained],durableFacts:[...record.durableFacts,...facts.values()]};
}

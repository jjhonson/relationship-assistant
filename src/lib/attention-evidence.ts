import { sourceObservations } from "./source-observations";
import { promiseOwnerLabel } from "./commitment-evidence";
import type { RelationshipRecord } from "./relationship-record";
import {homeInteractionDate} from "./home-date";
import type {HomeOpportunity} from "./home-view";

export function savedEvidenceHref(personId: string, sourceId: string, claimId?:string) {
  return "/relationships/" + encodeURIComponent(personId) + "?evidence=" + encodeURIComponent(sourceId) + (claimId ? "&claim="+encodeURIComponent(claimId) : "") + "#saved-evidence";
}

export function homeAttentionReason(item: HomeOpportunity): string {
  // The card already displays the commitment. Do not reconstruct dialogue,
  // assert that the work is unfinished, or repeat the reminder.
  if (item.kind !== "commitment") return item.context;
  return item.context === "Recorded as overdue" ? "Saved as overdue" : "Saved interpretation";
}

/** A cadence explanation already identifies the recorded contact date. A
 * commitment has no separate date line: its dated source links are sufficient. */
export function homeAttentionSources(item: HomeOpportunity) {
  return item.evidence.map(source => ({
    id: source.id,
    label: source.label + (item.kind === "cadence" && source.observedAt === item.observedAt
      ? "" : " · " + homeInteractionDate(source.observedAt)),
    href: source.href ?? savedEvidenceHref(item.relationshipId, source.id),
  }));
}

/** Only exact linked observations; never reconstruct original dialogue or attribute
 * a current changed fact to an earlier linked source. */
export function inspectSavedEvidence(record: RelationshipRecord, id: string, claimId?:string) {
  const source = record.sources.find(item => item.id === id);
  if (!source) return null;
  const observations = sourceObservations(record, source);
  const details: {label:string;value:string;claimId?:string}[] = [
    ...(source.messageExchange?.localTime ? [{label:"Copied local time · zone unspecified",value:source.messageExchange.localTime.join(" – ")}] : []),
    ...observations.topics.map((t,i)=>({label:source.pastedObservations ? t.topic : "Topic discussed · "+t.topic,value:t.state,claimId:"thread:"+source.id+":"+i})),
    ...(source.granola?.observations?.promises ?? []).map(p=>({label:"Promise reported at this meeting · "+promiseOwnerLabel(p.owner,record.personLabel),value:p.commitment})),
    ...(source.ownerObservations ?? []).map(item=>({label:"Your "+item.kind.toLowerCase()+(item.correctedAt ? " · Corrected "+item.correctedAt.slice(0,10) : ""),value:item.value})),
    ...record.openLoops.filter(loop => loop.sourceIds.includes(id)).map(loop => ({
      label: "Current recorded commitment · " + promiseOwnerLabel(loop.owner,record.personLabel) + " · " + loop.status, value: loop.commitment,
    })),
    ...(record.actionableMemoryFeedback ?? []).filter(item => item.sourceIds.includes(id)).map(item => ({
      label: item.completionEvidence ? "Original commitment · Fulfillment inferred" : "Reviewed memory · " + item.disposition, value: item.originalText,
    })),
    ...(record.actionableMemoryFeedback??[]).filter(item=>item.completionEvidence?.sourceId===id).map(item=>({
      label:"Fulfillment evidence · Saved interpretation",value:item.originalText,
    })),
    ...observations.threads
      .map(item => ({label:item.topic, value:item.state,claimId:"thread:"+item.id})),
    ...observations.facts
      .map(item => ({label:item.label, value:item.value,claimId:"fact:"+item.id})),
    ...observations.snapshotFacts.map((f,i) => ({label:f.label,value:f.value,claimId:"fact:"+source.id+":"+i})),
    ...(observations.unavailable ? [{label:"Historical detail",value:"The original detail for part of this conversation is unavailable."}] : []),
    ...(source.gmailImport?.deferredFacts ?? []).map(item => ({label:"Deferred observation · " + item.label,value:item.value})),
  ];
  const unique = [...new Map(details.map(item => [JSON.stringify([item.label,item.value]),item])).values()];
  return { id: source.id, label: source.label, day: source.observedAt,
    assumedYear: !!source.assumedMeetingYear, details: unique, claim: claimId ? details.find(item=>item.claimId===claimId) : undefined,
    uncertainSpeaker: !!source.speakerAttribution, uncertainDate: !!source.uncertainInteractionDate,
    canLink: (!source.granola && source.source==="transcript") || (source.source==="manual" && source.id.startsWith("pasted:")),
    referenceUrl:source.referenceUrl,
    captureId: source.id.startsWith("capture:") ? source.id.slice("capture:".length) : null };
}

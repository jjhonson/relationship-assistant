import type {AnswerEvidence} from "./relationship-entry";

// Stable across the client/server boundary, including omitted optional fields.
export function evidenceBasis(items:AnswerEvidence[]) {
  return JSON.stringify(items.map(i=>[i.id,i.label,i.value,i.claimId,i.status,i.relationshipId,i.observedAt,
    i.sources.map(s=>[s.id,s.source,s.label,s.observedAt,s.href])]));
}

import { createHash } from "node:crypto";
import { buildConnectionCandidates, dismissConnectionCandidate, userOwnsCommitment } from "./connection-subjects";
import { selectHomeOpportunities, type HomeOpportunity } from "./home-view";
import { dismissCadenceCycle } from "./relationship-cadence";
import { correctActionableMemory, type RelationshipRecord } from "./relationship-record";

export type HomeFeedbackDecision = "done" | "dismiss" | "not-important" | "incorrect";
const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, " ");

function observedCommitment(person: RelationshipRecord, item: HomeOpportunity) {
  if (item.kind !== "commitment" || !/^commitment:\d+$/.test(item.basisId)) return;
  const loop = person.openLoops[Number(item.basisId.slice("commitment:".length))];
  return loop?.commitment === item.topic ? loop : undefined;
}

/** Bind the rendered item to its exact observed basis, not a mutable array index. */
export function homeOpportunityToken(person: RelationshipRecord, item: HomeOpportunity): string {
  const loop = observedCommitment(person, item);
  return createHash("sha256").update(JSON.stringify([
    person.id, item.kind, item.basisId, item.topic, item.context, item.observedAt,
    item.evidence.map(({id,label,observedAt}) => [id,label,observedAt]).sort((a,b)=>a[0].localeCompare(b[0])),
    loop ? [loop.owner, loop.status, [...new Set(loop.sourceIds)].sort(), !!loop.userConfirmed] : null,
  ])).digest("hex");
}

export function applyHomeOpportunityFeedback(
  person: RelationshipRecord, token: string, decision: HomeFeedbackDecision, userLabel: string,
  today: string, now = new Date(),
): RelationshipRecord {
  if (!["done", "dismiss", "not-important", "incorrect"].includes(decision)) throw new Error("Unsupported attention response.");
  const current = selectHomeOpportunities([person], userLabel, 1, today)[0];
  if (!current || token !== homeOpportunityToken(person, current)) throw new Error("This attention item changed or was already handled.");
  if (current.kind === "cadence") {
    if (decision !== "dismiss") throw new Error("A catch-up suggestion is not a commitment.");
    return dismissCadenceCycle(person, current.basisId, today, now);
  }
  const loop = observedCommitment(person, current);
  if (!loop || !userOwnsCommitment(loop.owner, userLabel)) throw new Error("This is not your recorded commitment.");
  const candidate = buildConnectionCandidates(person, userLabel, true).find(item => item.id === current.basisId);
  if (!candidate || candidate.kind !== "commitment") throw new Error("This attention item changed.");
  if (decision === "dismiss" || decision === "not-important") {
    return dismissConnectionCandidate(person, candidate, now, {
      scope: "home", ...(decision === "not-important" ? { reason: "not-important" as const } : {}),
    });
  }
  // The existing correction primitive matches by normalized description and owner.
  // Refuse ambiguous duplicates rather than retire more than one observed promise.
  if (person.openLoops.filter(item => normalize(item.commitment) === normalize(loop.commitment) &&
      normalize(item.owner) === normalize(loop.owner)).length !== 1) {
    throw new Error("This commitment needs individual review.");
  }
  return correctActionableMemory(person, {kind:"open-loop", commitment:loop.commitment, owner:loop.owner},
    decision === "done" ? "Done" : "Incorrect", {}, now, decision === "incorrect");
}

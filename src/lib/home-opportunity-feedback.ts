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
  if (current.kind === "birthday") {
    if (decision!=="dismiss") throw Error("A birthday only supports dismissal.");
    return {...person,dismissedConnectionSubjects:[...(person.dismissedConnectionSubjects ?? []),
      {kind:"opportunity",scope:"home",description:current.basisId,sourceIds:current.evidence.map(s=>s.id),dismissedAt:now.toISOString()}]};
  }
  if (current.kind === "role-update") {
    if (decision !== "dismiss") throw new Error("A role update only supports dismissal.");
    return {...person,updatedAt:now.toISOString(),sources:person.sources.map(s=>s.id===current.basisId ? {...s,roleUpdateDismissed:true as const} : s)};
  }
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

/** Ephemeral receipt, not a new stored task or learning event. The version
 * includes the entire post-dismiss record and is stable across JSONB key order.
 * A stale receipt is rejected, even if the change appears unrelated. */
export type HomeDismissalReceipt = {
  token: string;
  version: string;
  kind: HomeOpportunity["kind"];
};
export type HomeDismissalFollowup = "undo" | "not-important" | "incorrect";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(canonical).join(",") + "]";
  if (value !== null && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return "{" + Object.keys(obj).sort().filter(key => obj[key] !== undefined)
      .map(key => JSON.stringify(key) + ":" + canonical(obj[key])).join(",") + "}";
  }
  return JSON.stringify(value) ?? "null";
}

function dismissalVersion(person: RelationshipRecord) {
  return createHash("sha256").update(canonical(person)).digest("hex");
}

export function homeDismissalReceipt(before: RelationshipRecord, after: RelationshipRecord,
  token: string, userLabel: string, today: string): HomeDismissalReceipt {
  const current = selectHomeOpportunities([before], userLabel, 1, today)[0];
  if (!current || token !== homeOpportunityToken(before,current) || before.id !== after.id) {
    throw new Error("This attention item changed.");
  }
  return { token, version: dismissalVersion(after), kind: current.kind };
}

/** Remove only the just-created neutral suppression in a temporary projection,
 * verify the original rendered basis, then apply the one selected follow-up.
 * No rollback of a whole record, no new permission, and no inferred preference. */
export function applyHomeDismissalFollowup(person: RelationshipRecord, receipt: HomeDismissalReceipt,
  followup: HomeDismissalFollowup, userLabel: string, today: string, now = new Date()): RelationshipRecord {
  if (!["undo","not-important","incorrect"].includes(followup) ||
      receipt.version !== dismissalVersion(person)) throw new Error("This dismissal has changed.");
  let restored: RelationshipRecord;
  if (receipt.kind === "commitment") {
    const dismissed = person.dismissedConnectionSubjects ?? [];
    const last = dismissed.at(-1);
    if (!last || last.scope !== "home" || last.kind !== "commitment" || last.reason !== undefined) {
      throw new Error("This neutral dismissal is no longer available.");
    }
    restored = {...person, dismissedConnectionSubjects: dismissed.slice(0,-1)};
  } else if (receipt.kind==="birthday" && followup==="undo") {
    const dismissed=person.dismissedConnectionSubjects ?? [];
    const last=dismissed.at(-1);
    if (last?.scope!=="home" || last.kind!=="opportunity" || !last.description.startsWith("birthday:")) throw Error("This birthday dismissal changed.");
    restored={...person,dismissedConnectionSubjects:dismissed.slice(0,-1)};
  } else if (receipt.kind === "cadence") {
    if (followup !== "undo" || !person.dismissedCadenceCycle) throw new Error("This catch-up dismissal has changed.");
    restored = {...person};
    delete restored.dismissedCadenceCycle;
  } else if (receipt.kind === "role-update" && followup === "undo") {
    const event = person.sources.find(s => {
      if (!s.roleUpdateDismissed) return false;
      const projection = {...person,sources:person.sources.map(item=>item.id===s.id ? {...item,roleUpdateDismissed:undefined} : item)};
      const candidate = selectHomeOpportunities([projection],userLabel,1,today)[0];
      return candidate?.basisId===s.id && homeOpportunityToken(projection,candidate)===receipt.token;
    });
    if (!event) throw new Error("This role update changed.");
    restored = {...person,sources:person.sources.map(s=>s.id===event.id ? {...s,roleUpdateDismissed:undefined} : s)};
  } else throw new Error("Unsupported dismissal.");
  const current = selectHomeOpportunities([restored],userLabel,1,today)[0];
  if (!current || current.kind !== receipt.kind || homeOpportunityToken(restored,current) !== receipt.token ||
      (receipt.kind === "cadence" && current.basisId !== person.dismissedCadenceCycle)) {
    throw new Error("This attention item changed.");
  }
  if (receipt.kind === "commitment") {
    // Verify that the removed suppression actually covered this candidate.
    const candidate = buildConnectionCandidates(restored,userLabel,true).find(item=>item.id===current.basisId);
    const last = person.dismissedConnectionSubjects!.at(-1)!;
    if (!candidate || normalize(last.description)!==normalize(candidate.description) ||
        candidate.evidence.length !== last.sourceIds.length ||
        !candidate.evidence.every(source=>last.sourceIds.includes(source.id))) throw new Error("This dismissal has changed.");
  }
  if (followup === "undo") return {...restored,updatedAt:now.toISOString()};
  return applyHomeOpportunityFeedback(restored,receipt.token,followup,userLabel,today,now);
}

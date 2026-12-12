import {cadenceStarter,upcomingBirthday} from "./maintenance-opportunity";
import { roleOpportunities, type RoleAcceptance } from "./role-acceptance";
import { roleEvent, roleIntention } from "./meeting-observations";
import { buildConnectionCandidates } from "./connection-subjects";
import type { ConnectionEvidence } from "./connection-subjects";
import type { RelationshipRecord } from "./relationship-record";
import { dueCadence, relationshipToday } from "./relationship-cadence";

/** A grounded reason to consider contact, not merely a remembered topic. */
export type HomeOpportunity = {
  id: string;
  relationshipId: string;
  personLabel: string;
  basisId: string;
  topic: string;
  context: string;
  observedAt: string;
  people?: import("./connection-group").ConnectionPerson[];
  evidence: (ConnectionEvidence & {href?: string})[];
  kind: "commitment" | "cadence" | "role-update" | "plan-connection" | "birthday";
};

/** Treat malformed or impossible interaction dates as unknown. */
function knownInteractionDate(value: string | null): string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return "";
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value ? value : "";
}

/** Keep the directory predictable; timely reasons to connect rank separately. */
export function orderHomeRelationships(people: RelationshipRecord[]) {
  return [...people].sort((a, b) =>
    a.personLabel.localeCompare(b.personLabel, undefined, { sensitivity: "base" }) ||
    a.personLabel.localeCompare(b.personLabel) || a.id.localeCompare(b.id));
}

/** Only dated, attributed context. No generic 'reach out' from a stale contact. */
export function homeRelationshipDetail(person: RelationshipRecord): string | null {
  const sourced = new Set(person.sources.map((source) => source.id));
  const thread = [...(person.activeThreads ?? [])]
    .filter((item) => item.sourceIds.some((id) => sourced.has(id)))
    .sort((a, b) => b.lastObservedAt.localeCompare(a.lastObservedAt))[0];
  if (thread?.topic.trim()) return thread.topic.trim();
  const fact = [...(person.durableFacts ?? [])]
    .filter((item) => item.category === "Interest" &&
      item.sourceIds.some((id) => sourced.has(id)))
    .sort((a, b) => b.lastObservedAt.localeCompare(a.lastObservedAt))[0];
  return fact?.value.trim() || null;
}

export function homeInteractionDate(value: string | null): string {
  const known = knownInteractionDate(value);
  if (!known) return "Not recorded";
  const date = new Date(known + "T00:00:00.000Z");
  return new Intl.DateTimeFormat("en-US", {
    month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
  }).format(date);
}

/**
 * Home answers "why now?", not "what could we talk about?".
 * Old interests, active threads, and future plans remain available for on-demand
 * preparation. They are never promoted merely because they were remembered.
 * No live external events are monitored in this release.
 */
export function selectHomeOpportunities(
  people: RelationshipRecord[],
  userLabel: string,
  limit = 3,
  today = relationshipToday(),
  roleEvents: RoleAcceptance[] = [],
): HomeOpportunity[] {
  const opportunities: Array<HomeOpportunity & { priority: number; daysPast: number }> = [];
  const activeRoles = roleOpportunities(roleEvents,people,today,true);
  const rolePeople = new Set(activeRoles.map(item => item.relationshipId));
  const visibleRoles = roleOpportunities(roleEvents,people,today);
  for (const person of people) {
    const commitments = buildConnectionCandidates(person, userLabel, true)
      .filter((item) => item.kind === "commitment")
      .map((item) => ({ ...item, evidence: item.evidence.filter((source) =>
        knownInteractionDate(source.observedAt) && source.observedAt <= today) }))
      .filter((item) => item.evidence.length > 0)
      .sort((a, b) => Number(b.timing.includes("Overdue")) - Number(a.timing.includes("Overdue")) ||
        b.evidence.map((s) => s.observedAt).sort().at(-1)!.localeCompare(
          a.evidence.map((s) => s.observedAt).sort().at(-1)!));
    const commitment = commitments[0];
    if (commitment) {
      const evidence = commitment.evidence.filter((source) =>
        knownInteractionDate(source.observedAt) && source.observedAt <= today);
      opportunities.push({
        id: person.id + ":" + commitment.id, relationshipId: person.id,
        personLabel: person.personLabel, basisId: commitment.id, kind: "commitment",
        topic: commitment.description,
        context: commitment.timing.includes("Overdue") ? "Recorded as overdue" : "Recorded as open",
        observedAt: evidence.map((s) => s.observedAt).sort().at(-1) ?? "",
        evidence, priority: commitment.timing.includes("Overdue") ? 0 : 1, daysPast: 0,
      });
      continue;
    }
    if (rolePeople.has(person.id)) continue;
    // Earlier v1 records can contain a person-scoped role source.
    const event = person.sources.filter(s=>s.roleUpdateBasis && s.observedAt <= today &&
      Date.parse(today)-Date.parse(s.observedAt) <= 14*86400000 &&
      s.ownerObservations?.some(item=>item.kind==="Experience" && item.value===roleEvent)).sort((a,b)=>b.observedAt.localeCompare(a.observedAt))[0];
    const basis = event && person.sources.find(s=>s.id===event.roleUpdateBasis && s.observedAt < event.observedAt &&
      s.ownerObservations?.some(item=>!item.correctedAt && item.kind==="Plan" && item.value===roleIntention));
    if (basis && event && !person.sources.some(s=>s.id.startsWith("pasted:") && s.observedAt>=event.observedAt &&
        s.ownerObservations?.some(item=>item.value===roleEvent))) {
      if (!event.roleUpdateDismissed) opportunities.push({kind:"role-update",id:event.id,relationshipId:person.id,personLabel:person.personLabel,
        basisId:event.id,topic:"Consider sharing your new role",context:"You said you would tell "+person.personLabel+" if you accepted a role. You have now recorded accepting one.",
        observedAt:event.observedAt,evidence:[basis,event].map(({id,label,observedAt})=>({id,label,observedAt})),priority:1,daysPast:0});
      continue;
    }
    const birthday=upcomingBirthday(person,today);
    if (birthday) {
      const {day,basisId,source}=birthday;
      opportunities.push({id:person.id+":"+basisId,kind:"birthday",relationshipId:person.id,personLabel:person.personLabel,
        topic:"Birthday · "+homeInteractionDate(day),context:"Birthday recorded in "+source.label+".",
        basisId,observedAt:source.observedAt,evidence:[{id:source.id,label:source.label,observedAt:source.observedAt}],priority:1,daysPast:0});
      continue;
    }
    const due = dueCadence(person, today);
    if (!due) continue;
    const last = person.lastInteractionAt!;
    const starter=cadenceStarter(person,today);
    opportunities.push({
      id: person.id + ":" + due.basisId, relationshipId: person.id,
      personLabel: person.personLabel, basisId: due.basisId, kind: "cadence",
      topic: starter?.question ?? "Time to catch up?",
      context: "Last recorded contact: " + homeInteractionDate(last) + ". " +
        (due.userSelected ? "Your preferred cadence: " : "Suggested cadence: ") +
        due.label.toLowerCase() + ".",
      observedAt: last,
      evidence: person.sources.filter((source) => source.id===starter?.source.id || source.observedAt === last &&
        (source.id.startsWith("pasted:") || source.source === "transcript" ||
         source.id.startsWith("connection-event:") || source.label === "Your note about a reported conversation"))
        .map(({ id, label, observedAt }) => ({ id, label, observedAt })),
      priority: 2, daysPast: due.daysPast,
    });
  }
  const ordinary = opportunities.sort((a, b) => a.priority - b.priority || b.daysPast - a.daysPast ||
    b.observedAt.localeCompare(a.observedAt) || a.personLabel.localeCompare(b.personLabel))
    .slice(0, Math.max(0, Math.min(limit, 3)))
    .map(({ priority: _priority, daysPast: _daysPast, ...item }) => {
      // Explicit projection keeps internal ranking fields out of the view.
      void _priority; void _daysPast;
      return item;
    });
  return limit > 0 ? [...ordinary.filter(item => item.kind === "commitment"), ...visibleRoles, ...ordinary.filter(item => item.kind !== "commitment")] : [];
}

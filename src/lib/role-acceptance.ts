import { validPastDate } from "./connection-journey";
import { roleEvent, roleIntention } from "./meeting-observations";
import type { RelationshipRecord, RelationshipSource } from "./relationship-record";
import type { HomeOpportunity } from "./home-view";

export type RoleMatch = { personId: string; sourceId: string; dismissal?: string };
export type RoleAcceptance = {
  id: string;
  day: string;
  requests: { id: string; scope: string }[];
  matches: RoleMatch[];
  retracted?: true;
};

function priorIntention(source: RelationshipSource, day: string) {
  return validPastDate(source.observedAt,day) && source.observedAt < day &&
    !source.uncertainInteractionDate && source.speakerAttribution !== "uncertain" &&
    source.ownerObservations?.some(item => !item.correctedAt && item.kind === "Plan" && item.value === roleIntention);
}

export function earlierRoleIntention(person: RelationshipRecord, day: string) {
  return person.sources.filter(source => priorIntention(source, day))
    .sort((a,b) => b.observedAt.localeCompare(a.observedAt))[0];
}

export function roleEventHref(id: string) {
  return "/moments#role-update-" + encodeURIComponent(id);
}

export function roleOpportunity(event: RoleAcceptance, match: RoleMatch, person: RelationshipRecord, today: string): HomeOpportunity | null {
  const age = Date.parse(today) - Date.parse(event.day);
  if (event.retracted || match.personId !== person.id || !(age >= 0 && age <= 14 * 86_400_000)) return null;
  const basis = person.sources.find(source => source.id === match.sourceId && priorIntention(source,event.day));
  if (!basis || person.sources.some(source => (source.granola || source.id.startsWith("pasted:")) && source.observedAt >= event.day &&
      source.observedAt <= today && !source.uncertainInteractionDate && source.speakerAttribution !== "uncertain" &&
      source.ownerObservations?.some(item => !item.correctedAt && item.kind === "Experience" && item.value === roleEvent))) return null;
  return {
    id: event.id + ":" + person.id, kind: "role-update", relationshipId: person.id, personLabel: person.personLabel,
    basisId: event.id, observedAt: event.day, topic: "Consider sharing your new role",
    context: "You said you would tell " + person.personLabel + " if you accepted a role. You have now recorded accepting one.",
    evidence: [{id:basis.id,label:basis.label,observedAt:basis.observedAt},
      {id:event.id,label:"Your role update",observedAt:event.day,href:roleEventHref(event.id)}],
  };
}

export function roleOpportunities(events: RoleAcceptance[], people: RelationshipRecord[], today: string, includeDismissed = false) {
  const byPerson = new Map(people.map(person => [person.id,person]));
  const matched = new Map<string,HomeOpportunity>();
  const seen = new Set<string>();
  for (const event of [...events].sort((a,b) => b.day.localeCompare(a.day))) {
    for (const match of event.matches) {
      const person = byPerson.get(match.personId);
      if (!person || seen.has(person.id)) continue;
      const item = roleOpportunity(event,match,person,today);
      if (item) {
        seen.add(person.id);
        if (!match.dismissal || includeDismissed) matched.set(person.id,item);
      }
    }
  }
  return [...matched.values()];
}

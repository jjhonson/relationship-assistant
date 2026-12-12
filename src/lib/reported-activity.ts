import type {ConnectionJourney} from "./connection-journey";

export function reportedActivity(journeys: ConnectionJourney[], today: string) {
  const start = new Date(Date.parse(today) - 27 * 86400000).toISOString().slice(0,10);
  return journeys.flatMap(journey => journey.events.flatMap(event => {
    if (event.happenedOn < start || event.happenedOn > today ||
        !["prepared", "sent", "interaction_occurred"].includes(event.kind)) return [];
    return [{id: event.id, day: event.happenedOn, kind: event.kind, personId: journey.relationshipId,
      journeyId: journey.id, subject: journey.subject}];
  })).sort((a,b) => b.day.localeCompare(a.day));
}

import type {CaptureEvent} from "./capture";
import {authoredNoteEligible, encounterLabel} from "./authored-note";

const goalEvidence = {
  rekindle: /\b(?:reconnect|used to|met again|old friend)\b/i,
  extend: /\b(?:first time|introduced|new neighbor|new neighbour)\b/i,
  develop: /\b(?:work together|practice together|collaborate|study together)\b/i,
};
export type DiscoveryGoal = keyof typeof goalEvidence;
export function discoverySuggestion(captures:CaptureEvent[], labels:string[], goal:DiscoveryGoal, excluded:string[]) {
  const firstNames = new Set(labels.map(label=>label.trim().split(/\s+/)[0].toLowerCase()));
  for (const note of captures.slice(0,8)) {
    if (excluded.includes(note.id) || note.contextRelationshipId || note.people.length || note.status !== "pending" ||
        note.source !== "user-text" || !authoredNoteEligible(note.note) || !goalEvidence[goal].test(note.note)) continue;
    const name = encounterLabel(note.note);
    if (name && !firstNames.has(name.split(" ")[0].toLowerCase())) {
      return {id:note.id, name, wording:note.note.slice(0,240), day:note.capturedAt};
    }
  }
  return null;
}

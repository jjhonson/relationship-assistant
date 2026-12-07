// Offline, invented shapes. No application entry point consumes this module.
import type { ReviewedHomeInput } from "../../src/app/home/actions";
import { latestContactAssertions, safeContactEmail } from "../../src/lib/contact-assertions";
import { attributedMeeting, exportAssignment } from "../../src/lib/framed-meeting";
import { meetingExportDay } from "../../src/lib/meeting-export";
import { parsePastedConversation } from "../../src/lib/pasted-conversation";
import { exactPreviouslyPastedConversation } from "../../src/lib/pasted-submission";
import type { RelationshipRecord } from "../../src/lib/relationship-record";
import { isCaptureForRelationship, type CaptureEvent } from "../../src/lib/capture";

type Speaker = "Speaker 1" | "Speaker 2";
type Turn = { startMs: number; speaker: Speaker; text: string };

// The fictional listing supplies a local encounter day and the non-owner roster.
// A real adapter must establish the account, time zone and roster semantics.
export type MockNote = {
  noteId: string;
  encounterDay: string;
  otherAttendees: string[];
};
export type MockPassage = {
  noteId: string;
  completeWindow: boolean;
  turns: Turn[];
};
type Review = {
  noteId: string;
  relationshipId: string;
  ownerSpeaker?: Speaker;
  fromMs: number;
  untilMs: number; // Exclusive; offsets refer to turn starts in this mock.
};
type Preview =
  | { state: "unavailable" | "invalid" | "review-person" | "review-speakers" | "incomplete" }
  | { state: "possible-duplicate"; sourceIds: string[] }
  | { state: "already-saved"; sourceId: string }
  | { state: "ready"; input: ReviewedHomeInput; turnStartsMs: number[] };

// In-memory preview of one explicitly selected meeting. Both the selection and
// the passage must refer to that meeting. A missing response has no fallback.
export function previewMeeting(
  note: MockNote | null, passage: MockPassage | null, review: Review,
  people: RelationshipRecord[], captures: CaptureEvent[], today: string,
): Preview {
  if (!note || !passage) return { state: "unavailable" };
  if (typeof note.noteId !== "string" || typeof note.encounterDay !== "string" ||
      !Array.isArray(note.otherAttendees) || !Array.isArray(passage.turns) ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(note.noteId) ||
      note.noteId !== review.noteId || passage.noteId !== review.noteId ||
      !meetingExportDay(note.encounterDay, today) || !/^\d{4}-\d{2}-\d{2}$/.test(note.encounterDay) ||
      !Number.isSafeInteger(review.fromMs) || !Number.isSafeInteger(review.untilMs) ||
      review.fromMs < 0 || review.untilMs <= review.fromMs || review.untilMs - review.fromMs > 300_000)
    return { state: "invalid" };
  if (passage.completeWindow !== true || !passage.turns.length) return { state: "incomplete" };

  if (note.otherAttendees.length !== 1) return { state: "review-person" };
  if (typeof note.otherAttendees[0] !== "string" || note.otherAttendees[0].length > 254) return { state: "invalid" };
  const email = note.otherAttendees[0].trim().toLowerCase();
  if (!safeContactEmail(email)) return { state: "invalid" };
  const matches = people.filter(person => {
    const reviewed = latestContactAssertions(person, today).get("Email");
    if (reviewed) return reviewed.contactAssertion.value.trim().toLowerCase() === email;
    return person.identities?.some(identity => identity.kind === "email" &&
      identity.confirmed && identity.value.trim().toLowerCase() === email);
  });
  if (matches.length !== 1 || matches[0].id !== review.relationshipId) return { state: "review-person" };
  const person = matches[0];
  if (passage.turns.length > 40) return { state: "invalid" };
  let previous = -1;
  for (const turn of passage.turns) {
    if (!turn || !Number.isSafeInteger(turn.startMs) || turn.startMs < review.fromMs ||
        turn.startMs >= review.untilMs || turn.startMs <= previous ||
        !["Speaker 1", "Speaker 2"].includes(turn.speaker) ||
        typeof turn.text !== "string" || !turn.text.trim() || turn.text.length > 1_000 ||
        /[\p{Cc}\p{Zl}\p{Zp}]/u.test(turn.text)) return { state: "invalid" };
    previous = turn.startMs;
  }
  if (!review.ownerSpeaker) return { state: "review-speakers" };
  const body = passage.turns.map(t => t.speaker + ": " + t.text.trim()).join("\n");
  const text = "Meeting Date: " + note.encounterDay + "\nTranscript:\n" + body;
  const frame = exportAssignment(text, person.personLabel);
  const expected = passage.turns.map(t => (t.speaker === review.ownerSpeaker ? "Me: " : "Them: ") + t.text.trim()).join("\n");
  if (!frame || attributedMeeting(frame, review.ownerSpeaker) !== expected) return { state: "review-speakers" };

  const parsed = parsePastedConversation({ source: "meeting", transcript: text, interactionDate: note.encounterDay });
  const exact = exactPreviouslyPastedConversation(person, { ...parsed, ownerSpeaker: review.ownerSpeaker });
  if (exact) return { state: "already-saved", sourceId: exact.id };

  // A manual recollection or differently formatted paste may report the same
  // encounter. Surface it for comparison even when multiple meetings fit.
  const candidates = person.sources.filter(s => s.observedAt === note.encounterDay &&
    (s.source === "transcript" || (s.id.startsWith("pasted:") && s.label === parsed.sourceLabel))).map(s => s.id);
  for (const capture of captures) {
    if (capture.reportedInteractionAt === note.encounterDay && isCaptureForRelationship(capture, person.id))
      candidates.push("capture:" + capture.id);
  }
  if (candidates.length) return { state: "possible-duplicate", sourceIds: [...new Set(candidates)] };
  return {
    state: "ready", turnStartsMs: passage.turns.map(t => t.startMs),
    input: { kind: "conversation", source: "meeting", text: parsed.transcript,
      relationshipId: person.id, interactionDate: parsed.interactionDate, ownerSpeaker: review.ownerSpeaker },
  };
}

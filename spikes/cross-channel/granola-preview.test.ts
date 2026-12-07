import { describe, expect, it } from "vitest";
import { applyContactAssertion } from "../../src/lib/contact-assertions";
import { newCaptureEvent } from "../../src/lib/capture";
import { attributedMeeting, exportAssignment } from "../../src/lib/framed-meeting";
import { extractAttributedTurns } from "../../src/lib/meeting-observations";
import { parsePastedConversation } from "../../src/lib/pasted-conversation";
import { pastedSubmissionDigest } from "../../src/lib/pasted-submission";
import { createManualRelationshipRecord } from "../../src/lib/relationship-record";
import { previewMeeting, type MockNote, type MockPassage } from "./granola-preview";

const today = "2026-12-06";
const email = "reed@example.test";
const note: MockNote = { noteId: "fictional-visit", encounterDay: "2025-10-21", otherAttendees: [email] };
const passage: MockPassage = {
  noteId: note.noteId, completeWindow: true, turns: [
    { startMs: 12_000, speaker: "Speaker 2", text: "I enjoy making lanterns." },
    { startMs: 19_000, speaker: "Speaker 1", text: "I plan to visit the workshop." },
  ],
};
function fixture() {
  const person = createManualRelationshipRecord("Reed Lark");
  person.identities.push({ id: "fictional-identity", kind: "email", value: email, source: "capture",
    label: "Fictional reviewed address", confirmed: true, sourceIds: [] });
  const review = { noteId: note.noteId, relationshipId: person.id,
    ownerSpeaker: "Speaker 1" as const, fromMs: 10_000, untilMs: 30_000 };
  return { person, review };
}

describe("one selected fictional meeting passage", () => {
  it("hands validated transient input to the existing parser and speaker-specific interpreter", () => {
    const { person, review } = fixture();
    const before = structuredClone(person);
    const preview = previewMeeting(note, passage, review, [person], [], today);
    expect(preview.state).toBe("ready");
    if (preview.state !== "ready") throw Error("Missing reviewed input");
    const { input } = preview;
    expect(input).toMatchObject({ kind: "conversation", source: "meeting",
      relationshipId: person.id, interactionDate: "2025-10-21", ownerSpeaker: "Speaker 1" });
    expect(preview.turnStartsMs).toEqual([12_000, 19_000]);
    expect(input.text).not.toContain(note.noteId);
    expect(input.text).not.toContain(email);
    const frame = exportAssignment(input.text, person.personLabel);
    const turns = frame && attributedMeeting(frame, input.ownerSpeaker);
    if (!turns) throw Error("Existing interpretation cannot resolve these turns");
    const observed = extractAttributedTurns(turns);
    expect(observed.extraction.durableFacts).toContainEqual(expect.objectContaining({ value: "making lanterns" }));
    expect(observed.owner).toContainEqual({ kind: "Plan", value: "visit the workshop" });
    expect(person).toEqual(before);
  });

  it("requires reviewed unique identity, a one-to-one roster and an explicit speaker assignment", () => {
    const { person, review } = fixture();
    expect(previewMeeting(note, passage, review, [person, fixture().person], [], today).state).toBe("review-person");
    expect(previewMeeting(note, passage, { ...review, relationshipId: "another" }, [person], [], today).state).toBe("review-person");
    expect(previewMeeting({ ...note, otherAttendees: [email, "extra@example.test"] }, passage, review, [person], [], today).state).toBe("review-person");
    expect(previewMeeting(note, passage, { ...review, ownerSpeaker: undefined }, [person], [], today).state).toBe("review-speakers");
    person.identities[0].confirmed = false;
    expect(previewMeeting(note, passage, review, [person], [], today).state).toBe("review-person");
  });

  it("respects the latest explicit email correction before using an old confirmed identity", () => {
    const { person, review } = fixture();
    const updated = applyContactAssertion(person, "Email: new@example.test",
      "aaaaaaaa-1111-4111-8111-111111111111", new Date("2026-12-04T12:00Z"), "UTC").record;
    expect(previewMeeting(note, passage, review, [updated], [], today).state).toBe("review-person");
    expect(previewMeeting({ ...note, otherAttendees: ["new@example.test"] }, passage, review, [updated], [], today).state).toBe("ready");
  });

  it("flags a differently captured meeting by reported encounter day, despite later capture", () => {
    const { person, review } = fixture();
    const event = newCaptureEvent("Fictional workshop visit", person.id, new Date("2025-11-03T17:00Z"),
      { reportedInteractionAt: note.encounterDay });
    expect(previewMeeting(note, passage, review, [person], [event], today)).toEqual({
      state: "possible-duplicate", sourceIds: ["capture:" + event.id],
    });
    expect(previewMeeting(note, passage, review, [person], [{ ...event, reportedInteractionAt: undefined }], today).state).toBe("ready");
  });

  it("recognizes exact saved pastes and defers changed text or speaker attribution to comparison", () => {
    const { person, review } = fixture();
    const first = previewMeeting(note, passage, review, [person], [], today);
    if (first.state !== "ready") throw Error("Missing fixture input");
    const parsed = parsePastedConversation({ ...first.input, transcript: first.input.text });
    const id = "pasted:fictional-receipt";
    person.sources.push({ id, source: "manual", label: parsed.sourceLabel, observedAt: parsed.interactionDate,
      submissionDigest: pastedSubmissionDigest({ ...parsed, ownerSpeaker: review.ownerSpeaker }) });
    expect(previewMeeting(note, passage, review, [person], [], today)).toEqual({ state: "already-saved", sourceId: id });
    expect(previewMeeting(note, passage, { ...review, ownerSpeaker: "Speaker 2" }, [person], [], today)).toEqual({
      state: "possible-duplicate", sourceIds: [id],
    });
    const edited = { ...passage, turns: passage.turns.map(t => ({ ...t, text: t.text + " Today." })) };
    expect(previewMeeting(note, edited, review, [person], [], today).state).toBe("possible-duplicate");
  });

  it("keeps missing and incomplete source responses out of capture", () => {
    const { person, review } = fixture();
    expect(previewMeeting(null, passage, review, [person], [], today)).toEqual({ state: "unavailable" });
    expect(previewMeeting(note, null, review, [person], [], today)).toEqual({ state: "unavailable" });
    expect(previewMeeting(note, { ...passage, completeWindow: false }, review, [person], [], today)).toEqual({ state: "incomplete" });
  });

  it("rejects mismatched notes, impossible dates, out-of-window turns and ambiguous text boundaries", () => {
    const { person, review } = fixture();
    expect(previewMeeting(note, { ...passage, noteId: "another" }, review, [person], [], today)).toEqual({ state: "invalid" });
    for (const encounterDay of ["2025-02-30", "2027-01-01"])
      expect(previewMeeting({ ...note, encounterDay }, passage, review, [person], [], today)).toEqual({ state: "invalid" });
    for (const first of [{ startMs: 9_900 }, { startMs: 30_000 }, { text: "One line.\nAnother line." }, { text: "x".repeat(1001) }]) {
      const turns = [{ ...passage.turns[0], ...first }, passage.turns[1]];
      expect(previewMeeting(note, { ...passage, turns }, review, [person], [], today)).toEqual({ state: "invalid" });
    }
  });
});

import { describe, expect, it } from "vitest";
import { commitmentCompletionCandidates, correctActionableMemory, mergeInteractionIntoRelationship, createManualRelationshipRecord, type RelationshipRecord } from "../relationship-record";
import { applyPersonImportMemory, type PersonImportMemoryInput } from "./person-import-memory";
import { planGmailMemoryRemoval, reviewPersonGmailMemory } from "./person-import-removal";
import { selectHomeOpportunities } from "../home-view";
import { pastedCompletionTokens } from "../commitment-evidence";
import { relationshipInteractionHistory } from "../relationship-overview";
import type { ConnectionJourney } from "../connection-journey";

const now = new Date("2026-11-28T18:00:00Z");
function fixture() {
  const record = createManualRelationshipRecord("Fictional Alex", "Former colleague", undefined, new Date("2026-10-01T18:00:00Z"));
  record.lastInteractionAt = "2026-10-01";
  record.sources.push({ id: "pasted:fixture", source: "transcript", observedAt: "2026-10-01", label: "Manual meeting" });
  record.durableFacts.push({ id: "manual", category: "Work", label: "Company", value: "Example Software",
    sourceIds: ["pasted:fixture"], firstObservedAt: "2026-10-01", lastObservedAt: "2026-10-01" });
  record.openLoops.push({ owner: "Owner", commitment: "Send a book", status: "Open", sourceIds: ["pasted:fixture"], userConfirmed: true });
  return record;
}
function evidence(record: RelationshipRecord, id: string, day: number, mailboxAddress = "owner@example.test"): PersonImportMemoryInput {
  const contactAddress = "alex@example.test";
  return {
    scope: { personId: record.id, mailboxAddress, confirmedAddresses: [contactAddress],
      ...(record.gmailMemoryRevision === undefined ? {} : { memoryRevision: record.gmailMemoryRevision }) },
    candidate: { providerKey: "gmail:" + mailboxAddress + ":" + id, messageId: id, threadId: "thread", observedAt: new Date(Date.UTC(2026, 10, day, 18)).toISOString(), direction: "received", contactAddress },
    extraction: { durableFacts: [
      { existingFactId: "", category: "Work", label: "Company", value: "Example Software" },
      { existingFactId: "", category: "Interest", label: "Interest", value: "Guitar" },
      { existingFactId: "", category: "Work", label: "Company", value: "Different Software" },
    ] },
  };
}
function learn(record: RelationshipRecord, input: PersonImportMemoryInput) {
  const result = applyPersonImportMemory([record], [], [], input, now, "America/Denver");
  if (result.kind !== "saved") throw new Error("Expected saved");
  return result.record;
}

describe("explicit source-aware Gmail memory removal", () => {
  it("removes only selected source evidence and restores independent contact and fact dates", () => {
    const original = fixture();
    const first = learn(original, evidence(original, "first", 10));
    const second = learn(first, evidence(first, "second", 20, "second-owner@example.test"));
    const review = reviewPersonGmailMemory(second);
    expect(review.sources.map((item) => item.mailbox)).toEqual(["second-owner@example.test", "owner@example.test"]);
    expect(review.sources[0].deferredFacts).toEqual([{ label: "Company", value: "Different Software" }]);
    expect(review.sources[0].facts.find((fact) => fact.label === "Company")?.otherEvidence).toBe(true);
    const removed = planGmailMemoryRemoval(second, [], [], [review.sources[0].id], review.version, now, "America/Denver");
    expect(removed.removedMessages).toBe(1);
    expect(removed.record.lastInteractionAt).toBe("2026-11-10");
    expect(removed.record.durableFacts.find((fact) => fact.id === "manual")?.lastObservedAt).toBe("2026-11-10");
    expect(removed.record.openLoops).toEqual(original.openLoops);
    expect(removed.record.sources.some((source) => source.gmailImport?.mailboxAddress === "second-owner@example.test")).toBe(false);
    const remaining = reviewPersonGmailMemory(removed.record);
    const all = planGmailMemoryRemoval(removed.record, [], [], [remaining.sources[0].id], remaining.version, now, "America/Denver");
    expect(all.record.durableFacts).toEqual(original.durableFacts);
    expect(all.record.sources).toEqual(original.sources);
    expect(all.record.lastInteractionAt).toBe(original.lastInteractionAt);
    expect(all.record.gmailBaselineContactDay).toBeUndefined();
    expect(all.record.openLoops).toEqual(original.openLoops);
    expect(relationshipInteractionHistory(all.record, [], [], "2026-11-28")).toHaveLength(1);
    expect(second.sources.filter((source) => source.gmailImport)).toHaveLength(2);
  });

  it("rejects stale reviews and attempts to remove manual or unrelated sources", () => {
    const original = fixture();
    const updated = learn(original, evidence(original, "first", 10));
    const review = reviewPersonGmailMemory(updated);
    expect(() => planGmailMemoryRemoval(updated, [], [], ["pasted:fixture"], review.version, now)).toThrow("Select saved");
    expect(() => planGmailMemoryRemoval(updated, [], [], ["gmail-import:" + "a".repeat(64)], review.version, now)).toThrow("not an imported");
    expect(() => planGmailMemoryRemoval({ ...updated, personLabel: "Changed" }, [], [], [review.sources[0].id], review.version, now)).toThrow("changed");
    expect(updated.sources).toHaveLength(3);
  });

  it("preserves user-confirmed journal events and independent later recency; detaches deleted basis", () => {
    const record = fixture();
    const updated = learn(record, evidence(record, "first", 10));
    const review = reviewPersonGmailMemory(updated);
    const journey: ConnectionJourney = { id: "journey", relationshipId: updated.id, subject: "User-approved guitar conversation",
      basisId: "fact:fixture", basisSourceIds: [review.sources[0].id], startedAt: now.toISOString(),
      events: [{ id: "event", kind: "interaction_occurred", happenedOn: "2026-11-10", recordedAt: now.toISOString(), summary: "User recorded meeting", outcome: "" }] };
    const removed = planGmailMemoryRemoval(updated, [], [journey], [review.sources[0].id], review.version, now, "America/Denver");
    expect(removed.record.lastInteractionAt).toBe("2026-11-10");
    expect(removed.journeys[0]).toEqual({ ...journey, basisId: "", basisSourceIds: [] });
    expect(removed.record.durableFacts).toEqual(record.durableFacts);
  });

  it("invalidates old import scopes after removal; only a new explicitly reviewed scope can restore evidence", () => {
    const original = fixture();
    const old = evidence(original, "first", 10);
    const updated = learn(original, old);
    const review = reviewPersonGmailMemory(updated);
    const removed = planGmailMemoryRemoval(updated, [], [], [review.sources[0].id], review.version, now).record;
    expect(applyPersonImportMemory([removed], [], [], old, now)).toMatchObject({ kind: "needs-review", reason: "memory-removed" });
    const fresh = evidence(removed, "first", 10);
    expect(learn(removed, fresh).sources.filter((source) => source.gmailImport)).toHaveLength(1);
  });

  it("withdraws only the deleted outcome and keeps a renewed promise and owner decision intact", () => {
    const record = fixture();
    const promise = { owner: "User", commitment: "Send the field guide", status: "Open" as const };
    record.openLoops.push({ ...promise, sourceIds: ["pasted:fixture"] });
    const input = evidence(record, "delivery", 10);
    input.extraction.completedCommitmentTokens = commitmentCompletionCandidates(record, "2026-11-10").map(c => c.token);
    const saved = learn(record, input);
    const source = reviewPersonGmailMemory(saved).sources[0];
    expect(source.commitments).toEqual([promise.commitment]);
    const extract = {summary: "", relationshipContexts: [], relationshipRoles: [], tags: [], durableFacts: [],
      activeThreads: [], openLoops: [promise], stewardshipOpportunities: [], unknowns: []};
    const renewed = mergeInteractionIntoRelationship(saved, extract, {id: "renewed", source: "manual",
      label: "Later meeting", observedAt: "2026-11-12"}, now);
    const removed = planGmailMemoryRemoval(renewed, [], [], [source.id], reviewPersonGmailMemory(renewed).version, now).record;
    expect(removed.openLoops).toEqual(renewed.openLoops);
    expect(removed.actionableMemoryFeedback?.at(-1)).toMatchObject({ disposition: "Outcome unknown after source removal",
      originalText: promise.commitment, sourceIds: ["pasted:fixture"] });
    expect(JSON.stringify(removed)).not.toContain(source.id);
    expect(relationshipInteractionHistory(removed, [], [], "2026-11-29").some(e => e.label.includes("fulfillment"))).toBe(false);
    expect(applyPersonImportMemory([removed], [], [], input, now)).toMatchObject({kind:"needs-review", reason:"memory-removed"});
    const backfill = mergeInteractionIntoRelationship(removed, extract, {id: "backfill", source: "manual",
      label: "Earlier note", observedAt: "2026-11-05"}, now);
    expect(backfill.openLoops).toEqual(renewed.openLoops);
  });

  it("resolves a withdrawn outcome from independent dated evidence without raising an old reminder", () => {
    const original = createManualRelationshipRecord("Fictional Alex");
    original.contactCadenceDays = 0;
    const promise = { owner: "User", commitment: "Send the guide", status: "Open" as const };
    const source = (id: string, day: string) => ({id, observedAt: day, source: "manual" as const, label: "Fictional meeting"});
    const empty = {summary: "", relationshipContexts: [], relationshipRoles: [], tags: [], durableFacts: [],
      activeThreads: [], openLoops: [], stewardshipOpportunities: [], unknowns: []};
    const initial = mergeInteractionIntoRelationship(original, {...empty, openLoops: [promise]}, source("initial","2026-11-02"), now);
    const gmail = evidence(initial, "delivery", 5);
    gmail.extraction.completedCommitmentTokens = commitmentCompletionCandidates(initial, "2026-11-05").map(c => c.token);
    const closed = learn(initial, gmail);
    const review = reviewPersonGmailMemory(closed);
    const withdrawn = planGmailMemoryRemoval(closed, [], [], [review.sources[0].id], review.version, now).record;

    function report(record: RelationshipRecord, day: string, text = "Me: I sent the guide.") {
      const candidates = commitmentCompletionCandidates(record, day).map(({loop, token, latestPromiseDay, historyItem}) =>
        ({ ...loop, token, latestPromiseDay, withdrawn: Boolean(historyItem) }));
      return pastedCompletionTokens(text, record.personLabel, day, candidates, []);
    }
    expect(selectHomeOpportunities([withdrawn], "User", 3, "2026-11-28")).toEqual([]);
    expect(report(withdrawn, "2026-11-02")).toEqual([]);
    for (const text of ["Me: I plan to send the guide.", "Them: I sent the guide.", "Summary: I sent the guide.",
      "Me: Imagine saying this.\nMe: I sent the guide.", "Me: I sent part of the guide."]) {
      expect(report(withdrawn, "2026-11-08", text)).toEqual([]);
    }
    const originalReplay = mergeInteractionIntoRelationship(withdrawn, {...empty,openLoops:[promise]}, source("copy","2026-11-02"), now);
    expect(originalReplay.openLoops).toEqual([]);

    const tokens = report(withdrawn, "2026-11-08");
    expect(tokens).toHaveLength(1);
    expect(tokens).not.toEqual(gmail.extraction.completedCommitmentTokens);
    const restore = {...empty, completedCommitmentTokens: tokens};
    const resolved = mergeInteractionIntoRelationship(withdrawn, restore, source("independent","2026-11-08"), now);
    expect(resolved.actionableMemoryFeedback).toHaveLength(1);
    expect(resolved.actionableMemoryFeedback?.[0]).toMatchObject({originalText:promise.commitment, disposition:"Done",
      sourceIds:["initial"], completionEvidence:{sourceId:"independent", observedAt:"2026-11-08"}});
    expect(selectHomeOpportunities([resolved], "User", 3, "2026-11-28")).toEqual([]);
    expect(JSON.stringify(resolved)).not.toContain(review.sources[0].id);

    // The November 28 removal is not a promise date. A later November 10
    // promise learned after removal keeps its own basis and Home reminder.
    const renewed = mergeInteractionIntoRelationship(withdrawn, {...empty, openLoops: [promise]}, source("renewed","2026-11-10"), now);
    expect(renewed.openLoops).toEqual([{...promise, sourceIds:["renewed"]}]);
    expect(report(renewed, "2026-11-08")).toEqual(tokens);
    expect(report(renewed, "2026-11-10")).toEqual([]);
    expect(report(renewed, "2026-11-11")).toEqual([]);
    const backfilled = mergeInteractionIntoRelationship(renewed, restore, source("independent","2026-11-08"), now);
    expect(backfilled.openLoops).toEqual(renewed.openLoops);
    expect(backfilled.actionableMemoryFeedback).toEqual(resolved.actionableMemoryFeedback);
    // An in-flight proposal for later evidence loses authority on renewal.
    const stale = {...empty, completedCommitmentTokens: report(withdrawn, "2026-11-12")};
    expect(mergeInteractionIntoRelationship(renewed, stale, source("ambiguous","2026-11-12"), now)
      .actionableMemoryFeedback).toEqual(renewed.actionableMemoryFeedback);
    for (const disposition of ["Done","Incorrect","Not relevant","Edit"] as const) {
      const decided = correctActionableMemory(renewed, {kind:"open-loop",...promise}, disposition,
        {text:"Send the revised guide"}, now);
      expect(report(decided, "2026-11-12")).toEqual([]);
      const saved = mergeInteractionIntoRelationship(decided, restore, source("independent","2026-11-08"), now);
      expect(saved.openLoops).toEqual(decided.openLoops);
      expect(saved.actionableMemoryFeedback?.[1]).toEqual(decided.actionableMemoryFeedback?.[1]);
    }
  });

  it("does not silently discard unexpected dependent memory", () => {
    const original = fixture();
    const updated = learn(original, evidence(original, "first", 10));
    const id = reviewPersonGmailMemory(updated).sources[0].id;
    updated.openLoops.push({ owner: "Owner", commitment: "Independent review needed", status: "Open", sourceIds: [id] });
    expect(() => planGmailMemoryRemoval(updated, [], [], [id], reviewPersonGmailMemory(updated).version, now)).toThrow("dependent memory");
  });
});

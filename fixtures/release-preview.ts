import { extractAttributedTurns } from "../src/lib/meeting-observations";
import { createManualRelationshipRecord, correctActionableMemory, commitmentCompletionCandidates,
  mergeInteractionIntoRelationship, type InteractionExtraction, type RelationshipRecord } from "../src/lib/relationship-record";
import { gmailCompletionTokens, pastedCompletionTokens } from "../src/lib/commitment-evidence";
import { applyPersonImportMemory, type PersonImportMemoryInput } from "../src/lib/gmail/person-import-memory";
import { planGmailMemoryRemoval, reviewPersonGmailMemory } from "../src/lib/gmail/person-import-removal";
import { applyContactAssertion } from "../src/lib/contact-assertions";

const now = new Date("2026-11-22T18:00:00Z");
const empty: InteractionExtraction = { summary: "", openLoops: [], activeThreads: [], durableFacts: [], relationshipContexts: [],
  relationshipRoles: [], tags: [], unknowns: [], stewardshipOpportunities: [] };
function meeting(record: RelationshipRecord, day: string, extraction: Partial<InteractionExtraction>) {
  return mergeInteractionIntoRelationship(record, { ...empty, ...extraction }, {
    id: "pasted:" + record.id + "-" + day, source: "manual", observedAt: day, label: "Manually pasted meeting or call",
  }, now);
}
function person(label: string) {
  return createManualRelationshipRecord(label, undefined, undefined, new Date("2026-10-31T18:00:00Z"));
}
const fact = (label: string, value: string, category: "Location" | "Interest" | "Work" = "Location") =>
  ({ existingFactId: "", category, label, value });
const promise = (commitment: string, owner = "User") => ({ commitment, owner, status: "Open" as const });

function candidates(record: RelationshipRecord, day: string) {
  return commitmentCompletionCandidates(record, day).map(({ token, loop, latestPromiseDay, historyItem }) =>
    ({ token, ...loop, latestPromiseDay, withdrawn: Boolean(historyItem) }));
}
function imported(record: RelationshipRecord, direction: "sent" | "received", day: string, body: string, address: string) {
  const mailbox = "owner@example.test";
  const id = direction + day;
  const input: PersonImportMemoryInput = {
    scope: { personId: record.id, confirmedAddresses: [address], mailboxAddress: mailbox },
    candidate: { direction, providerKey: "gmail:" + mailbox + ":" + id, contactAddress: address, messageId: id,
      threadId: "releasefixture", observedAt: day + "T18:00:00.000Z" },
    extraction: { durableFacts: [], completedCommitmentTokens: gmailCompletionTokens(body, direction,
      record.personLabel, day, candidates(record, day)) },
  };
  const result = applyPersonImportMemory([record], [], [], input, now);
  if (result.kind !== "saved") throw Error("Expected a fictional import");
  if (applyPersonImportMemory([result.record], [], [], input, now).kind !== "duplicate") throw Error("Import replayed");
  return result.record;
}

export function releasePreviewRecords() {
  const rich = person("Rowan Vale");
  rich.identities.push({id:"preview-rowan-email",kind:"email",value:"rowan@example.test",source:"capture",confirmed:true,
    label:"Confirmed fictional address",sourceIds:[]});
  let rowan = meeting(rich, "2026-11-02", {
    durableFacts: [fact("Home city", "Boulder, Colorado (Denver metropolitan area)"),
      fact("Office city", "Boston, MA", "Work"), fact("Job title","CFO","Work"), fact("Title","Chief Financial Officer","Work"), fact("Interest", "Oral history", "Interest"),
      fact("Project experience","Previously led acquisition integration for a regional studio","Work"),
      fact("How we met","Met at a recording workshop","Interest"),
      {existingFactId:"",category:"Family",label:"Spouse",value:"Ellis"},
      {existingFactId:"",category:"Family",label:"Child",value:"Robin was in grade school at the time of the workshop"}],
    openLoops: [promise("Send the field guide"), promise("Return the recorder", rich.personLabel),
      promise("Submit the interview notes"), promise("Book the studio"), promise("Send the budget")],
  });
  rowan = correctActionableMemory(rowan, {kind:"open-loop", commitment:"Send the budget", owner:"User"}, "Done", {},
    new Date("2026-11-04T18:00:00Z"));
  const day = "2026-11-06";
  const pending = candidates(rowan, day);
  const quote = "I submitted the interview notes.";
  const token = pending.find(c => c.commitment === "Submit the interview notes")!.token;
  rowan = meeting(rowan, day, { completedCommitmentTokens: pastedCompletionTokens(
    "## Summary\nThe studio was booked.\n## Transcript\nMe: " + quote + "\nThem: Thanks.",
    rowan.personLabel, day, pending, [{ token, evidence: quote }]) });
  rowan = imported(rowan, "sent", "2026-11-08", "I sent the field guide.", "rowan@example.test");
  rowan = imported(rowan, "received", "2026-11-10", "I returned the recorder.", "rowan@example.test");
  rowan = imported(rowan, "sent", "2026-11-12", "I plan to book the studio.", "rowan@example.test");
  rowan = meeting(rowan, "2026-11-15", {openLoops: [promise("Send the field guide")]});

  let quinn = meeting(person("Quinn Reed"), "2026-11-01", { openLoops: [promise("Send the trail map"), promise("Return the compass")],
    durableFacts: [fact("Home city", "Springfield"), {existingFactId:"",category:"Family",label:"Household member",value:"River"}] });
  quinn = imported(quinn, "sent", "2026-11-07", "I sent the trail map.", "quinn@example.test");
  quinn = imported(quinn, "sent", "2026-11-09", "I returned the compass.", "quinn@example.test");
  const review = reviewPersonGmailMemory(quinn);
  quinn = planGmailMemoryRemoval(quinn, [], [], review.sources.map(source => source.id), review.version, now).record;

  const reportDay = "2026-11-12";
  quinn = meeting(quinn, reportDay, { completedCommitmentTokens: pastedCompletionTokens(
    "Me: I returned the compass.", quinn.personLabel, reportDay, candidates(quinn, reportDay), []) });

  const lane = applyContactAssertion(person("Lane Moss"), "Home location: Denver, CO",
    "11111111-1111-4111-8111-111111111111", new Date("2026-11-01T18:00:00Z")).record;
  const conflict = meeting(lane, "2026-11-05", { durableFacts: [fact("Home city", "Boston, MA")] });
  const office = meeting(person("Avery Lake"), "2026-11-05", { durableFacts: [fact("Office city", "Denver, CO", "Work"),fact("Former role","CFO","Work"),fact("Project experience","Supported post-merger integration","Work")] });
  const earlier = meeting(office,"2025-10-10",{
    durableFacts:[fact("Professional expertise","Specializes in textile conservation","Work"),
      fact("Golf","Plays golf every Sunday","Interest")],
  });
  // A v1 fact can carry a later fact date than its linked source. That source
  // provides background and does not support the fact’s current wording.
  earlier.durableFacts.find(item=>item.label==="Professional expertise")!.lastObservedAt="2025-10-17";
  const trip = extractAttributedTurns("Them: I’m going to the coast next week.");
  const avery = meeting(earlier,"2026-11-18",{
    activeThreads:[...trip.extraction.activeThreads,{existingThreadId:"",topic:"Print exchange",state:"Completed the print exchange",
      whyItMatters:"",nextChangeSignal:""}],
    openLoops:[promise("Share the hiking route",office.personLabel)],
    durableFacts:[{existingFactId:"",category:"Family",label:"Family care",value:"Helping a parent settle in after a move"},
      {existingFactId:"",category:"Personal",label:"Shared history",value:"The owner had received the field journal."},
      fact("Golf course","Practiced at Willow Links","Interest"),fact("Golf equipment","Uses a borrowed putter","Interest"),
      fact("Golf lesson","Practiced the short game","Interest"),fact("Employment history","February 2017 – May 2019 · Cedar Bay, OR","Work")],
  });
  return [rowan, quinn, conflict, avery, person("Kit Finch")];
}

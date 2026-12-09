import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { inspectSavedEvidence } from "../../lib/attention-evidence";
import { conversationTakeaways } from "../../lib/conversation-takeaways";
import { createManualRelationshipRecord } from "../../lib/relationship-record";
import { getRelationship, saveRelationship } from "../../lib/relationship-store";
import { learnFromPastedConversation } from "./actions";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cwd = process.cwd();
let directory: string;
let person = createManualRelationshipRecord("Fictional Arden");

beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "fictional-conversation-"));
  process.chdir(directory);
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("RA_DATASET_MODE", "fictional");
  vi.stubEnv("RA_STORAGE_BACKEND", "json");
  vi.stubEnv("OPENAI_API_KEY", "fictional-mock");
  person = createManualRelationshipRecord("Fictional Arden");
  await saveRelationship(person);
});
afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  await rm(directory, {recursive:true, force:true});
});

function report(state: string, value: string, existingFactId = "") {
  return Response.json({output:[{content:[{type:"output_text",text:JSON.stringify({
    summary:"Discussion", relationshipContexts:[], relationshipRoles:[], tags:[], openLoops:[],
    unknowns:[], stewardshipOpportunities:[], completedCommitments:[],
    activeThreads:[{topic:"Coast trip",state,existingThreadId:"",whyItMatters:"Travel",nextChangeSignal:"News"}],
    durableFacts:[{category:"Interest",label:"Map project",value,existingFactId}],
  })}]}]});
}

function form(text: string, day = "2026-11-28", id = randomUUID()) {
  const data = new FormData();
  data.set("submissionId", id);
  data.set("source", "notes");
  data.set("interactionDate", day);
  data.set("transcript", text);
  return data;
}

it("keeps independent topic and fact evidence through same-day updates, older imports and replay", async () => {
  const send = vi.fn().mockResolvedValueOnce(report("Probably completed the trip", "Sketching"));
  vi.stubGlobal("fetch", send);
  const firstForm = form("First fictional discussion about the coast and maps.");
  const first = await learnFromPastedConversation(person.id, firstForm);
  const one = (await getRelationship(person.id))!;
  send.mockResolvedValueOnce(report("Postponed the trip", "Printing", one.durableFacts[0].id));
  const second = await learnFromPastedConversation(person.id, form("A separate update about the coast."));
  send.mockResolvedValueOnce(report("Considering a trip", "Planning", one.durableFacts[0].id));
  const older = await learnFromPastedConversation(person.id, form("Earlier discussion about a possible trip.", "2026-10-01"));
  expect(await learnFromPastedConversation(person.id, firstForm)).toEqual(first);
  expect(send).toHaveBeenCalledTimes(3);
  const saved = (await getRelationship(person.id))!;
  expect(saved.activeThreads[0].state).toBe("Postponed the trip");
  expect(saved.durableFacts.find(f => f.id === one.durableFacts[0].id)?.value).toBe("Printing");
  for (const [receipt, state, value] of [
    [first, "Probably completed the trip", "Sketching"],
    [second, "Postponed the trip", "Printing"],
    [older, "Considering a trip", "Planning"],
  ] as const) {
    const source = saved.sources.find(s => s.id === receipt.sourceId)!;
    const evidence = inspectSavedEvidence(saved, source.id)!.details;
    const takeaways = conversationTakeaways(saved, source);
    for (const rows of [evidence, takeaways]) {
      const values = rows.map(row => row.value);
      expect(values).toContain(state);
      expect(values).toContain(value);
      if (source.id !== second.sourceId) expect(values).not.toContain("Postponed the trip");
    }
  }
});

it("retains legacy links and independent corrections without guessing a shared claim", () => {
  const source = {id:"pasted:first",label:"Earlier conversation",source:"manual" as const,observedAt:"2026-10-03",
    referenceUrl:"https://notes.example.test/first",
    ownerObservations:[{kind:"Project" as const,value:"Corrected map title",correctedAt:"2026-11-01T00:00:00Z"}]};
  const other = {...source,id:"pasted:second"};
  const sourceIds = [source.id,other.id];
  const legacy = {...person,sources:[source,other],
    activeThreads:[{id:"topic",topic:"Trip",state:"Postponed",lastObservedAt:source.observedAt,sourceIds,whyItMatters:"",nextChangeSignal:""}],
    durableFacts:[{id:"fact",category:"Interest" as const,label:"Map",value:"Printing",firstObservedAt:source.observedAt,lastObservedAt:source.observedAt,sourceIds}]};
  for (const s of legacy.sources) {
    const details = inspectSavedEvidence(legacy,s.id)!;
    expect(details.referenceUrl).toBe(source.referenceUrl);
    expect(details.details.map(d => d.value)).toEqual(["Corrected map title",expect.stringContaining("unavailable")]);
    expect(conversationTakeaways(legacy,s).map(d => d.value)).toEqual(["Corrected map title"]);
  }
  expect(inspectSavedEvidence(person,source.id)).toBeNull();
});

it("shares identical overlapping submissions and rejects a changed person or text before interpretation", async () => {
  const pending = Promise.withResolvers<Response>();
  const send = vi.fn().mockReturnValue(pending.promise);
  vi.stubGlobal("fetch",send);
  const another = createManualRelationshipRecord("Fictional Merle");
  await saveRelationship(another);
  const id = randomUUID();
  const data = form("Fictional same-day conversation.","2026-11-28",id);
  const first = learnFromPastedConversation(person.id,data);
  await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(1));
  const second = learnFromPastedConversation(person.id,data);
  // A conflict must finish while the authorized interpretation is still pending.
  await expect(learnFromPastedConversation(another.id,data)).rejects.toThrow();
  await expect(learnFromPastedConversation(person.id,form("Changed text.","2026-11-28",id))).rejects.toThrow();
  pending.resolve(report("Postponed the trip","Sketching"));
  const receipt = await first;
  expect(await second).toEqual(receipt);
  expect(await learnFromPastedConversation(person.id,data)).toEqual(receipt);
  expect(send).toHaveBeenCalledTimes(1);
  expect((await getRelationship(person.id))!.sources.filter(s => s.id === receipt.sourceId)).toHaveLength(1);
  await expect(learnFromPastedConversation(another.id,data)).rejects.toThrow();
  expect(send).toHaveBeenCalledTimes(1);
});

it("clears failed work and starts another interpretation only on explicit submission", async () => {
  const send = vi.fn().mockRejectedValueOnce(new Error("fictional network failure"))
    .mockResolvedValueOnce(report("Planning the trip","Exploring"))
    .mockResolvedValueOnce(report("Returned from the trip","Published"));
  vi.stubGlobal("fetch",send);
  const data = form("Fictional discussion needing an explicit retry.");
  await expect(learnFromPastedConversation(person.id,data)).rejects.toMatchObject({stage:"extract"});
  expect(send).toHaveBeenCalledTimes(1);
  const saved = await learnFromPastedConversation(person.id,data);
  expect(await learnFromPastedConversation(person.id,data)).toEqual(saved);
  await learnFromPastedConversation(person.id,form("A different fictional report."));
  expect(send).toHaveBeenCalledTimes(3);
});


it("keeps an invalid derived fact out of both the record and its archive", async () => {
  const response = await report("Postponed the trip","Printing").json();
  const extraction = JSON.parse(response.output[0].content[0].text);
  extraction.durableFacts[0].category = "unsupported";
  response.output[0].content[0].text = JSON.stringify(extraction);
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json(response)));
  await expect(learnFromPastedConversation(person.id,form("A fictional malformed interpretation."))).rejects.toMatchObject({stage:"extract"});
  expect((await getRelationship(person.id))!.sources).toEqual(person.sources);
});

it("keeps a bounded receipt and identifies omitted historical detail", async () => {
  const response = await report("Postponed the trip","Printing").json();
  const extraction = JSON.parse(response.output[0].content[0].text);
  extraction.durableFacts = Array.from({length:21},(_,i) => ({...extraction.durableFacts[0],value:"Map "+i}));
  response.output[0].content[0].text = JSON.stringify(extraction);
  vi.stubGlobal("fetch",vi.fn().mockResolvedValue(Response.json(response)));
  const receipt = await learnFromPastedConversation(person.id,form("Many fictional map projects."));
  const saved = (await getRelationship(person.id))!;
  const snapshot = saved.sources.find(s => s.id === receipt.sourceId)!.pastedObservations!;
  expect(snapshot.facts).toHaveLength(20);
  expect(snapshot.limited).toBe(true);
  expect(inspectSavedEvidence(saved,receipt.sourceId)?.details).toContainEqual({label:"Historical detail",value:expect.stringContaining("unavailable")});
});

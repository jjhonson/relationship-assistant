import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { redirect } from "next/navigation";
import { correctRelationshipName } from "../app/relationships/capture-actions";
import { updateRelationshipLabels, updateRelationshipIntention } from "../app/relationships/actions";
import { relationshipEditBasis, createManualRelationshipRecord, type RelationshipRecord } from "./relationship-record";
import { householdMembers, householdProposal } from "./household-clarification";
import { relationshipPortrait } from "./relationship-overview";
import { updateConversationReference, confirmHouseholdRole, correctSavedActionableMemory, saveNewCapture, saveRelationship, saveRoleUpdate } from "./relationship-store";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn((destination: string) => { if (destination.includes("editConflict")) throw Error("review required"); }) }));

let person: RelationshipRecord;
type Document = { version: number; relationships: RelationshipRecord[]; captures: unknown[] };
let document: Document;
let revision: number;
let competing: Document | undefined;
let conflicts: number;
let alwaysConflict: boolean;

beforeEach(async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("RA_STORAGE_BACKEND", "supabase");
  vi.stubEnv("RA_SUPABASE_URL", "https://example.supabase.co");
  vi.stubEnv("RA_SUPABASE_SECRET_KEY", "sb_secret_fixture");
  vi.stubEnv("RA_DB_OWNER_ID", "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  person = createManualRelationshipRecord("Fictional Rowan");
  person.sources[0].ownerObservations = [{ kind: "Plan", value: "Tell this person if I accept a new role" }];
  person.sources[0].observedAt = "2026-11-01";
  person.openLoops = [{ commitment: "Share a fictional book", owner: "Jason", status: "Open", sourceIds: [person.sources[0].id] }];
  revision = -1;
  conflicts = 0;
  competing = undefined;
  alwaysConflict = false;
  vi.stubGlobal("fetch", async (url: string, options: RequestInit) => {
    const body = JSON.parse(String(options.body));
    if (url.endsWith("ra_store_read")) return Response.json(revision < 0 ? null : { revision, document });
    expect(url).toMatch(/ra_store_write$/);
    if (competing || alwaysConflict) {
      document = competing ?? document;
      competing = undefined;
      revision++;
    }
    if (revision !== body.p_expected_revision) {
      conflicts++;
      return Response.json({ code: "40001" }, { status: 409 });
    }
    document = body.p_document;
    return Response.json(++revision);
  });
  await saveRelationship(person);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

async function evidenceAndDecisions() {
  await correctSavedActionableMemory(person.id, {kind: "open-loop", ...person.openLoops[0]}, "Done");
  await saveNewCapture("A new fictional note", person.id, { reportedInteractionAt: "2026-11-10" });
  await saveRoleUpdate(person.id, document.relationships[0].personLabel, "dddddddd-dddd-4ddd-8ddd-dddddddddddd", "2026-11-12");
}
const edits = [
  ["name", correctRelationshipName, {personLabel: "Fictional Renamed"}],
  ["labels", updateRelationshipLabels, {context: "Family", role: "Friend"}],
  ["intention", updateRelationshipIntention, {intentionMode: "Stay Close", desiredOutcome: "Trade book suggestions"}],
] as const;

for (const [field, action, values] of edits) {
  async function edit() {
    const form = new FormData();
    for (const [key, value] of Object.entries(values)) form.set(key, value);
    await action(person.id, relationshipEditBasis(person, field), form);
  }
  it(field + " rebases on a committed correction, source, capture and role match after CAS rejection", async () => {
    const original = structuredClone(document);
    await evidenceAndDecisions();
    const newer = structuredClone(document);
    competing = newer;
    document = original;
    await edit();
    expect(conflicts).toBe(1);
    expect(document).toMatchObject({captures: newer.captures, roleAcceptances: [{matches:[{personId:person.id}]}]});
    expect(document.relationships[0]).toMatchObject({
      sources: newer.relationships[0].sources, openLoops: [], actionableMemoryFeedback: [{disposition:"Done"}],
    });
  });
  it(field + " refuses to overwrite the same field changed since the form was displayed", async () => {
    const original = structuredClone(document);
    await edit();
    const changed = structuredClone(document);
    competing = changed;
    document = original;
    await expect(edit()).rejects.toThrow("review required");
    expect(redirect).toHaveBeenCalledWith("/relationships/" + person.id + "?editConflict=" + field);
    expect(document).toEqual(changed);
  });
  it(field + " survives a concurrent decision that retries after the edit commits", async () => {
    const original = structuredClone(document);
    await edit();
    const edited = structuredClone(document.relationships[0]);
    competing = document;
    document = original;
    await evidenceAndDecisions();
    expect(conflicts).toBe(1);
    expect(document.relationships[0]).toMatchObject({personLabel: edited.personLabel,
      relationshipContexts: edited.relationshipContexts, relationshipRoles: edited.relationshipRoles,
      ...(edited.intention ? { intention: edited.intention } : {}), openLoops: []});
  });
}

it("exhausted conflicts and a duplicate create leave committed data intact", async () => {
  await expect(saveRelationship({...person, openLoops: []})).rejects.toThrow("already exists");
  const original = structuredClone(document);
  alwaysConflict = true;
  const form = new FormData();
  form.set("personLabel", "New fictional name");
  await expect(correctRelationshipName(person.id, relationshipEditBasis(person, "name"), form)).rejects.toThrow("retry");
  expect(conflicts).toBe(4);
  expect(document).toEqual(original);
});

it("concurrent owner labels and intention are retained in either commit order", async () => {
  for (const order of [[edits[1], edits[2]], [edits[2], edits[1]]]) {
    const initial = structuredClone(document);
    for (const [index, [field, action, values]] of order.entries()) {
      const form = new FormData();
      for (const [key, value] of Object.entries(values)) form.set(key, value);
      if (index === 1) { competing = document; document = initial; }
      await action(person.id, relationshipEditBasis(person, field), form);
    }
    expect(document.relationships[0]).toMatchObject({
      relationshipContexts: ["Family"], relationshipRoles: ["Friend"], intention: {mode:"Stay Close"},
    });
    document = initial;
  }
  expect(conflicts).toBe(2);
});

it("confirms a named household member once, preserves history and rejects stale corrections", async () => {
  const rec = document.relationships[0];
  const source = {id:"pasted:fictional-house",source:"manual" as const,label:"Conversation",observedAt:"2026-11-08"};
  rec.sources.push(source);
  rec.durableFacts.push({id:"member",category:"Family",label:"Household member",value:"River",firstObservedAt:source.observedAt,
    lastObservedAt:source.observedAt,sourceIds:[source.id]});
  const today = "2027-01-01";
  const propose = (line:string) => householdProposal(document.relationships[0],line,today)!;
  const original = propose("River is their sibling.");
  expect(householdMembers(rec,today)[0].confirmed).toBeUndefined();
  expect(propose("Maybe River is their spouse")).toBeNull();
  const request = "77777777-7777-4777-8777-777777777777";
  const confirm = (review: typeof original, id:string) => confirmHouseholdRole(rec.id,rec.personLabel,review,id);
  await confirm(original,request);
  await confirm(original,request);
  await expect(confirm({...original,role:"parent"},"88888888-8888-4888-8888-888888888888")).rejects.toThrow("changed");
  await confirm(propose("River is their roommate"),"99999999-9999-4999-8999-999999999999");
  const saved = document.relationships[0];
  expect(saved.durableFacts.filter(f=>f.value==="River")).toHaveLength(3);
  expect(relationshipPortrait(saved,today).flatMap(group=>group.items).filter(f=>f.value==="River").map(f=>f.label)).toEqual(["Roommate"]);
  expect(saved.lastInteractionAt).toBe(rec.lastInteractionAt);
});

it("edits only the supplied source link and refuses stale, unsafe and cross-person changes", async () => {
  const id = "pasted:fictional-reference";
  document.relationships[0].sources.push({id,source:"manual",label:"Conversation",observedAt:"2026-11-11"});
  const url = "https://notes.example.test/meetings/fixture";
  expect(await updateConversationReference(person.id,id,"",url)).toBe(true);
  expect(await updateConversationReference(person.id,id,"",url)).toBe(true);
  expect(await updateConversationReference(person.id,id,"","https://notes.example.test/another")).toBe(false);
  expect(await updateConversationReference(person.id,id,url,"javascript:alert(1)")).toBe(false);
  expect(await updateConversationReference("another-person",id,url,"")).toBe(false);
  expect(document.relationships[0].sources.at(-1)?.referenceUrl).toBe(url);
  expect(await updateConversationReference(person.id,id,url,"")).toBe(true);
  expect(document.relationships[0].sources.at(-1)).not.toHaveProperty("referenceUrl");
});

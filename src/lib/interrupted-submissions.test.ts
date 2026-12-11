import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { randomUUID } from "node:crypto";
import { redirect } from "next/navigation";
import { submitHomeText } from "../app/home/actions";
import { saveUserMoment } from "../app/moments/actions";
import { saveQuickCaptureWithoutRedirect } from "../app/relationships/capture-actions";
import { createManualRelationshipRecord } from "./relationship-record";
import { listPersonalMoments, saveNewCapture, savePersonalMoment, saveRelationship, setPersonalMomentConsideration } from "./relationship-store";

vi.mock("next/cache", () => ({revalidatePath: vi.fn()}));
vi.mock("next/navigation", () => ({redirect: vi.fn()}));
const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
let document: {captures: {id:string}[];moments:{id:string}[]};
let revision: number;
let loseAck: boolean;
let readsUnavailable: boolean;
let writes: number;
const model = vi.fn();
beforeEach(() => {
  revision = -1;
  writes = 0;
  readsUnavailable = false;
  loseAck = false;
  vi.clearAllMocks();
  for (const [key, value] of Object.entries({NODE_ENV:"development", RA_STORAGE_BACKEND:"supabase",
    RA_DATASET_MODE:"fictional",RA_SUPABASE_URL:"https://example.supabase.co", RA_DB_OWNER_ID:owner,
    RA_SUPABASE_SECRET_KEY:"sb_secret_fixture", OPENAI_API_KEY:""})) vi.stubEnv(key,value);
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url === "https://api.openai.com/v1/responses") return model();
    expect(url).toMatch(/^https:\/\/example\.supabase\.co\/rest\/v1\/rpc\/ra_store_/);
    const body = JSON.parse(String(init.body));
    expect(body.p_owner_id).toBe(owner);
    if (url.endsWith("ra_store_read")) {
      if (readsUnavailable) throw Error("fictional read outage");
      return Response.json(revision < 0 ? null : {document,revision});
    }
    expect(body.p_expected_revision).toBe(revision);
    document = body.p_document;
    writes++;
    revision++;
    if (loseAck) {
      loseAck = false;
      readsUnavailable = true;
      throw Error("fictional response lost after commit");
    }
    return Response.json(revision);
  });
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it.each(["Moments composer", "new person", "role update"])("%s retains its receipt after commit and an unavailable confirmation read", async kind => {
  const input = {submissionId:randomUUID(), moments:kind === "Moments composer",
    text:kind === "new person" ? "Add Rowan Vale" : kind === "role update" ? "I accepted a new role." : "I liked a radio documentary."};
  loseAck = true;
  const first = await submitHomeText(input);
  expect(first).toMatchObject({state:"failed",stage:"save",message:expect.stringContaining("could not be confirmed")});
  expect(writes).toBe(1);
  readsUnavailable = false;
  const retry = await submitHomeText(input);
  expect(retry.state).toBe("saved");
  if (retry.state !== "saved") throw Error("Missing receipt");
  if (kind === "Moments composer") expect(document.moments).toHaveLength(1);
  const expected = kind === "Moments composer" ? `/moments?saved=${document.moments[0].id}#moment-${document.moments[0].id}` :
    kind === "role update" ? "/moments#role-update-" + input.submissionId : "/relationships/" + input.submissionId;
  expect(retry.destination).toBe(expected);
  expect(model).not.toHaveBeenCalled();
});

it("dedicated Moment action preserves its ID and later review choice, and a fresh key permits another entry", async () => {
  const form = new FormData();
  form.set("description", "An original fictional Moment");
  form.set("submissionId", randomUUID());
  loseAck = true;
  await expect(saveUserMoment(form)).rejects.toThrow("could not be confirmed");
  const id = document.moments[0].id;
  readsUnavailable = false;
  await setPersonalMomentConsideration(id, "consider-people");
  await saveUserMoment(form);
  expect(redirect).toHaveBeenLastCalledWith("/moments?saved=" + id);
  expect(await listPersonalMoments()).toMatchObject([{id, consideration:"consider-people"}]);
  form.set("submissionId",randomUUID());
  await saveUserMoment(form);
  expect(document.moments).toHaveLength(2);
});

it("replaying an authored capture uses its scoped receipt without another model call", async () => {
  const person = await saveRelationship(createManualRelationshipRecord("Fictional Rowan"));
  const other = await saveRelationship(createManualRelationshipRecord("Fictional Ash"));
  vi.stubEnv("OPENAI_API_KEY", "synthetic-key");
  model.mockImplementation(() => Response.json({}, {status:503}));
  const form = new FormData();
  form.set("note", "An authored fictional note.");
  form.set("submissionId", randomUUID());
  const first = await saveQuickCaptureWithoutRedirect(person.id,form);
  expect(model).toHaveBeenCalledTimes(1);
  // The first response is discarded by the caller.
  expect(await saveQuickCaptureWithoutRedirect(person.id,form)).toEqual(first);
  await expect(saveQuickCaptureWithoutRedirect(other.id,form)).rejects.toThrow("different material");
  expect(document.captures).toHaveLength(1);
  expect(model).toHaveBeenCalledTimes(1);
});

it("the Home classifier is called once when a note commits but both acknowledgements are unavailable", async () => {
  const person = await saveRelationship(createManualRelationshipRecord("Fictional Rowan"));
  vi.stubEnv("OPENAI_API_KEY", "synthetic-key");
  model.mockImplementation(() => Response.json({output:[{content:[{type:"output_text",text:JSON.stringify({
    kind:"note", source:"unspecified", dateEvidence:"unknown", interactionDate:"", summary:"A fictional note", question:"",
  })}]}]}));
  const input = {text:"Fictional Rowan makes ceramics.",submissionId:randomUUID(),choices:{kind:"note" as const,relationshipId:person.id}};
  const before = writes;
  loseAck = true;
  expect(await submitHomeText(input)).toMatchObject({state:"failed",stage:"save"});
  expect(model).toHaveBeenCalledTimes(1);
  readsUnavailable = false;
  expect(await submitHomeText(input)).toMatchObject({state:"saved",destination:"/captures/" + document.captures[0].id});
  expect(await submitHomeText({...input,choices:{...input.choices,relationshipId:randomUUID()}})).toMatchObject({state:"failed"});
  expect(model).toHaveBeenCalledTimes(1);
  expect(writes).toBe(before + 1);
});

it("case-equivalent request IDs cannot produce a second receipt", async () => {
  const id = "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
  await savePersonalMoment({description:"Fictional note", requestId:id});
  await expect(savePersonalMoment({description:"Another note", requestId:id.toUpperCase()})).rejects.toThrow("different material");
  expect(document.moments).toHaveLength(1);
});

it("a v1 authored receipt still reopens after upgrade without reclassification", async () => {
  const person = await saveRelationship(createManualRelationshipRecord("Fictional Rowan"));
  const other = await saveRelationship(createManualRelationshipRecord("Fictional Ash"));
  const input = {text:"A fictional ceramics discussion.",submissionId:randomUUID(),contextRelationshipId:person.id};
  const capture = await saveNewCapture(input.text,person.id,{requestId:input.submissionId});
  const previous = revision;
  vi.stubEnv("OPENAI_API_KEY","synthetic-key");
  expect(await submitHomeText(input)).toMatchObject({state:"saved",destination:"/captures/"+capture.id});
  expect(await submitHomeText({...input,contextRelationshipId:other.id})).toMatchObject({state:"failed"});
  expect(model).not.toHaveBeenCalled();
  expect(revision).toBe(previous);
});

it("finds the manual receipt on explicit retry after losing write and confirmation responses", async () => {
  const { learnFromPastedConversation } = await import("../app/relationships/actions");
  const person = createManualRelationshipRecord("Fictional River");
  await saveRelationship(person);
  vi.stubEnv("OPENAI_API_KEY","fictional-only");
  model.mockResolvedValueOnce(Response.json({output:[{content:[{type:"output_text",text:JSON.stringify({
    summary:"Sparse discussion",relationshipContexts:[],relationshipRoles:[],tags:[],durableFacts:[],
    activeThreads:[],openLoops:[],unknowns:[],stewardshipOpportunities:[],completedCommitments:[],
  })}]}]}));
  const data = new FormData();
  const id = randomUUID();
  for (const [k,v] of Object.entries({submissionId:id,source:"notes",interactionDate:"2026-11-03",transcript:"A fictional conversation about maps."})) data.set(k,v);
  loseAck = true;
  await expect(learnFromPastedConversation(person.id,data)).rejects.toMatchObject({stage:"save"});
  expect(model).toHaveBeenCalledTimes(1);
  readsUnavailable = false;
  const authorizedWrites = writes;
  expect(await learnFromPastedConversation(person.id,data)).toEqual({relationshipId:person.id,sourceId:"pasted:"+id});
  expect(writes).toBe(authorizedWrites);
  expect(model).toHaveBeenCalledTimes(1);
});

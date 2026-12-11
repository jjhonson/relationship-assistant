import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectedBudget, selectedModel, personalImportSettings } from "../../../scripts/granola-pilot-grant.mjs";
import { EventEmitter } from "node:events";
import { request } from "node:https";
import { Readable } from "node:stream";
import { selectedRequest } from "../selected-conversation";
import { createPersonalMoment } from "../personal-moment";
import { selectPlanConnection } from "../connected-plan";
import { conversationTakeaways } from "../conversation-takeaways";
import { earlier, workshop, fixtureModelPost } from "../../../fixtures/selected-conversation";
import { selectedPreviewRecords } from "../../../fixtures/selected-preview-records";
import { fixtureOwner, selectedFixtureTransport } from "./fixture";
import { privateModelPost } from "./model-transport";
import { privateGranolaGet } from "./transport";
import { startGranola,listGranola,selectGranola,saveGranola,cancelGranola,confirmGranolaPerson,checkGranolaEncounter,searchGranolaPeople } from "../../app/home/granola/actions";
import { prepareConversation } from "../dialogue-recall";
import { relationshipMemory, relationshipContactFields } from "../relationship-overview";
import { inspectSavedEvidence } from "../attention-evidence";
import { correctOwnerObservation, reviewGranolaRemoval, removeGranolaSource, commitGranolaImport } from "../relationship-store";
import { extractAttributedTurns } from "../meeting-observations";

const browser=vi.hoisted(()=>({cookies:new Map<string,string>(),origin:"http://localhost:3001"}));
vi.mock("next/headers",()=>({headers:async()=>new Headers({host:"localhost:3001",origin:browser.origin}),
  cookies:async()=>({get:(k:string)=>({value:browser.cookies.get(k)}),set:(k:string,v:string)=>browser.cookies.set(k,v)})}));
vi.mock("node:https",async original=>({...await original<typeof import("node:https")>(),request:vi.fn()}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("./transport",()=>({privateGranolaGet:vi.fn()}));
vi.mock("./model-transport",()=>({privateModelPost:vi.fn()}));
vi.mock("./pilot-connection",async original=>({...await original<typeof import("./pilot-connection")>(),pacePilotGet:async()=>{}}));
const provider=vi.mocked(privateGranolaGet), model=vi.mocked(privateModelPost);
const policy={
  RA_PERSONAL_GRANOLA_IMPORT:"selected-memory",RA_PERSONAL_GRANOLA_MODEL:selectedModel,RA_PERSONAL_GRANOLA_BUDGET:selectedBudget,
  RA_PERSONAL_GRANOLA_WRITE:"selected-derived-memory",RA_PERSONAL_GRANOLA_MODEL_KEY:"fictional-model-only",
  RA_PERSONAL_GRANOLA_OWNER:fixtureOwner,RA_PERSONAL_GRANOLA_KEY:"fictional-notes-only",RA_PERSONAL_GRANOLA_CONNECTION_ID:"fictional-notes",
  RA_PERSONAL_DB_OWNER_ID:"22222222-2222-4222-8222-222222222222",RA_PERSONAL_SUPABASE_URL:"https://fictional.supabase.co"
};
const protectedFile=".data/personal.env",old=process.cwd();
const protectedText=Object.entries(policy).map(([k,v])=>k+"="+v).join("\n");
const fixtureDocument=()=>({version:1,raDatasetPurpose:"personal",relationships:selectedPreviewRecords(),captures:[],moments:[],connectionJourneys:[]});
let document:ReturnType<typeof fixtureDocument>,dir:string,revision:number,writes:number;
let onWrite:(()=>Response|undefined)|undefined;
beforeEach(async()=>{
  dir=await mkdtemp(join(tmpdir(),"ra-selected-"));process.chdir(dir);
  await mkdir(".data",{mode:0o700});await writeFile(protectedFile,protectedText,{mode:0o600});
  for (const [k,v] of Object.entries({...policy,VITEST:"",NODE_ENV:"production",RA_STORAGE_BACKEND:"supabase",RA_DATASET_MODE:"personal",
    CODESPACES:"true",RA_PERSONAL_DATA_ENABLED:"yes",NEXT_TELEMETRY_DISABLED:"1",RA_PERSONAL_SUPABASE_SECRET_KEY:"sb_secret_fixture",
    RA_DB_OWNER_ID:"11111111-1111-4111-8111-111111111111",OPENAI_API_KEY:"unrelated-manual-fixture"})) vi.stubEnv(k,v);
  document=fixtureDocument();revision=1;writes=0;onWrite=undefined;
  browser.cookies.clear();browser.origin="http://localhost:3001";
  provider.mockReset().mockImplementation(selectedFixtureTransport);
  model.mockReset().mockImplementation(async(_epoch,body)=>fixtureModelPost(body));
  vi.spyOn(globalThis,"fetch").mockImplementation(async(url,init)=>{
    const target=new URL(String(url));
    if (target.origin!==policy.RA_PERSONAL_SUPABASE_URL || init?.method!=="POST") throw Error("Unexpected fixture request");
    const body=JSON.parse(String(init.body));
    expect(body.p_owner_id).toBe(policy.RA_PERSONAL_DB_OWNER_ID);
    if (target.pathname.endsWith("/ra_store_read")) return Response.json({document,revision});
    if (!target.pathname.endsWith("/ra_store_write")) throw Error("Unexpected fixture RPC");
    writes++;
    const interrupted=onWrite?.();
    if (interrupted) return interrupted;
    expect(body.p_expected_revision).toBe(revision);expect(body.p_document.raDatasetPurpose).toBe("personal");
    document=body.p_document;return Response.json(++revision);
  });
});
afterEach(async()=>{vi.restoreAllMocks();vi.unstubAllEnvs();process.chdir(old);await rm(dir,{recursive:true,force:true});});
async function listed(before="") {
  const opened=await startGranola();if (!opened.ok) throw Error(opened.message);
  const list=await listGranola(before,undefined,opened.challenge);if (list.kind!=="list") throw Error(JSON.stringify(list));
  return list.items;
}
async function offered() {
  const review=await selectGranola((await listed())[0].handle);
  if (review.kind!=="permission") throw Error(JSON.stringify(review));
  expect(review).toMatchObject({model:selectedModel,fixture:false,day:"2026-11-20",count:8});
  return review;
}

it("uses the protected personal action, validates model output, rebases a CAS conflict and replays the receipt",async()=>{
  const offer=await offered();
  expect(model).not.toHaveBeenCalled();expect(writes).toBe(0);
  // A third-party/other-worker change to the dataset revision can be rebased.
  onWrite=()=>{onWrite=undefined;revision++;return Response.json({code:"40001"},{status:409});};
  const answers=await Promise.all([1,2].map(()=>saveGranola(offer.handle,offer.day,true,true)));
  expect(answers.map(r=>r.kind)).toEqual(["saved","saved"]);
  expect(writes).toBe(2);expect(model).toHaveBeenCalledTimes(1);
  const [person,kit]=document.relationships;
  const source=person.sources.find(s=>s.granola)!;
  expect(source.granola?.spans).toHaveLength(3);
  expect(source.granola?.observations?.threads).toEqual([{topic:"the listening booth",state:"On hold pending a quiet space"}]);
  expect(person.openLoops).toHaveLength(0);
  expect(person.actionableMemoryFeedback).toContainEqual(expect.objectContaining({originalText:"send the field guide",completionEvidence:expect.objectContaining({sourceId:source.id})}));
  const rendered=prepareConversation(person,[],offer.day);
  expect(rendered.message).toContain("Where do things stand with the listening booth?");
  expect(rendered.message).toContain("the listening booth, which was on hold pending a quiet space");
  expect(rendered.evidence.some(e=>e.sources.some(s=>s.id===source.id))).toBe(true);
  const memory=relationshipMemory(person,offer.day);
  expect(memory).toContainEqual(expect.objectContaining({section:"Earlier chapters",sourceId:"pasted:workshop",value:expect.stringContaining("Might open")}));
  expect(memory).toContainEqual(expect.objectContaining({section:"Shared history",value:"Met recording the ferry interviews"}));
  expect(relationshipContactFields(person,offer.day).find(f=>f.label==="Location")?.primary?.value).toBe("Elm Bay");
  expect(inspectSavedEvidence(person,source.id)?.details.map(d=>d.value)).toContain("Sunday harbor recordings with their daughter");
  expect(prepareConversation(kit,[],offer.day).message).toContain("don’t have a specific topic");
  expect(JSON.stringify(document)).not.toMatch(/medical invoice|neighbor said|enroll the visitor|fictional-model-only|I enjoy field recording\.|"output_text"/);
  const items=await listed();
  expect((await selectGranola(items[0].handle)).kind).toBe("saved");
  expect((await selectGranola(items[1].handle)).kind).toBe("overlap");expect(model).toHaveBeenCalledTimes(1);
  await correctOwnerObservation(person.id,source.id,source.ownerObservations![0],"I am building a listening cart.");
  const removal=await reviewGranolaRemoval(person.id,source.id);
  await removeGranolaSource(person.id,source.id,removal.version,()=>{});
  const after=document.relationships[0];
  expect(after.sources.some(s=>s.id===source.id)).toBe(false);
  expect(after.sources.flatMap(s=>s.ownerObservations??[])).toContainEqual(expect.objectContaining({value:"a listening cart",correctedAt:expect.any(String)}));
  expect(after.durableFacts.some(f=>f.value==="field recording")).toBe(false);
  expect(after.openLoops).toHaveLength(0);
  expect(relationshipMemory(after,offer.day)).toContainEqual(expect.objectContaining({section:"Looking ahead",sourceId:"pasted:workshop"}));
});

it("requires a checked date, speaker decision, reviewed handle and explicit permission on sparse input",async()=>{
  const item=(await listed("2025-05-01"))[0],choice=await selectGranola(item.handle);
  if (choice.kind!=="choice") throw Error(JSON.stringify(choice));
  const matches=await searchGranolaPeople(choice.handle,"Kit");if (!matches.ok) throw Error(matches.message);
  const person=matches.items[0],review=await confirmGranolaPerson(choice.handle,person.id,person.revision);
  if (review.kind!=="review") throw Error(JSON.stringify(review));
  expect((await saveGranola(review.handle,"2025-04-02",true,true)).kind).toBe("error");
  expect((await checkGranolaEncounter(review.handle,"2025-04-02",false)).kind).toBe("error");
  const offer=await checkGranolaEncounter(review.handle,"2025-04-02",true);
  if (offer.kind!=="permission") throw Error(JSON.stringify(offer));
  expect((await saveGranola(offer.handle,"2025-04-03",true,true)).kind).toBe("error");
  expect((await saveGranola(offer.handle,offer.day,true,false)).kind).toBe("error");
  expect(writes).toBe(0);expect(model).not.toHaveBeenCalled();
  expect(await saveGranola(offer.handle,offer.day,true,true)).toMatchObject({kind:"saved",takeaways:[]});
  expect(model).toHaveBeenCalledTimes(1);expect(document.relationships[1].durableFacts).toHaveLength(0);
});
it.each(["model","budget","write","wrong file owner binding","ordinary key alone","read only","permissions","fictional mode","wrong origin","wrong cookie","expired","disconnect","changed text","provider failure","lock"])("rejects %s before making a model request or write",async problem=>{
  const offer=await offered();
  if (problem==="model") vi.stubEnv("RA_PERSONAL_GRANOLA_MODEL","unapproved");
  if (problem==="budget") await writeFile(protectedFile,protectedText.replace(selectedBudget,"unbounded"));
  if (problem==="write") vi.stubEnv("RA_PERSONAL_GRANOLA_WRITE",undefined);
  if (problem==="wrong file owner binding") await writeFile(protectedFile,protectedText.replace(policy.RA_PERSONAL_DB_OWNER_ID,"wrong"));
  if (problem==="ordinary key alone") vi.stubEnv("RA_PERSONAL_GRANOLA_MODEL_KEY",undefined);
  if (problem==="read only") vi.stubEnv("RA_PERSONAL_GRANOLA_IMPORT","selected-review");
  if (problem==="permissions") await chmod(protectedFile,0o644);
  if (problem==="fictional mode") vi.stubEnv("RA_DATASET_MODE","fictional");
  if (problem==="wrong origin") browser.origin="http://elsewhere.test";
  if (problem==="wrong cookie") browser.cookies.clear();
  if (problem==="expired") vi.spyOn(Date,"now").mockReturnValue(Date.now()+601_000);
  if (problem==="disconnect") await cancelGranola();
  if (problem==="lock") await writeFile(".data/selected-memory.lock","");
  if (problem==="provider failure") provider.mockResolvedValue(new Response(null,{status:403}));
  if (problem==="changed text") provider.mockImplementation(async(u,i)=>{
    const data=await(await selectedFixtureTransport(u,i)).json();
    if (data.transcript) data.transcript[0].text="Revised dialogue.";return Response.json(data);
  });
  expect((await saveGranola(offer.handle,offer.day,true,true)).kind).toBe("error");expect(writes).toBe(0);expect(model).not.toHaveBeenCalled();
});
it.each(["disconnect","withdraw write permission","changed transcript","model refusal","target change","failed write","CAS target change"])("rechecks %s after transfer and refuses to charge the same review again",async problem=>{
  const offer=await offered();
  model.mockImplementationOnce(async(_epoch,body)=>{
    if (problem==="disconnect") await cancelGranola();
    if (problem==="withdraw write permission") await writeFile(protectedFile,"# revoked");
    if (problem==="changed transcript") provider.mockImplementation(async(u,i)=>{
      const data=await(await selectedFixtureTransport(u,i)).json();
      if (data.transcript) data.transcript[0].text="A different story.";return Response.json(data);
    });
    if (problem==="target change") document.relationships[0].personLabel="Changed";
    if (problem==="model refusal") return Response.json({status:"incomplete"});
    if (problem==="failed write") onWrite=()=>new Response(null,{status:503});
    if (problem==="CAS target change") onWrite=()=>{
      onWrite=undefined;document.relationships[0].personLabel="Changed";return Response.json({code:"40001"},{status:409});
    };
    return fixtureModelPost(body);
  });
  for (let n=0;n<2;n++) expect((await saveGranola(offer.handle,offer.day,true,true)).kind).toBe("error");
  expect(model).toHaveBeenCalledTimes(1);expect(writes).toBe(["failed write","CAS target change"].includes(problem)?1:0);
  expect(document.relationships[0].sources.some(s=>s.granola)).toBe(false);
});
it("refuses a store write using the protected settings and an invented capability",async()=>{
  const {scope}=personalImportSettings();
  const input={scope,noteId:"not_fictional00001",version:"version",personId:document.relationships[0].id,email:"",digest:"digest",day:"2026-11-20"};
  for (const permit of [undefined,{}]) await expect(commitGranolaImport(input,{id:"x",source:"transcript",label:"x",observedAt:input.day},
    extractAttributedTurns("").extraction,input.day,"rev",()=>{},async()=>{},permit)).rejects.toThrow();
  expect(writes).toBe(0);expect(model).not.toHaveBeenCalled();
});


it("uses the native fixed-host envelope and refuses extra tools or a replaced credential before transport",async()=>{
  const {privateModelPost:post}=await vi.importActual<typeof import("./model-transport")>("./model-transport");
  const config=personalImportSettings(),body=selectedRequest("2026-11-20",workshop),signal=new AbortController().signal;
  const socket=vi.mocked(request);
  const stream=Object.assign(Readable.from([Buffer.from("{}")]),{statusCode:200});
  const req=Object.assign(new EventEmitter(),{end:vi.fn()});
  socket.mockImplementationOnce((...args:unknown[])=>{
    const callback=args.at(-1) as (res:typeof stream)=>void;
    callback(stream);return req as unknown as ReturnType<typeof request>;
  });
  const response=await post(config.epoch,body,signal);
  expect(await response.text()).toBe("{}");
  expect(socket).toHaveBeenCalledWith("https://api.openai.com/v1/responses",expect.objectContaining({method:"POST",signal,
    headers:expect.objectContaining({authorization:"Bearer fictional-model-only"})}),expect.any(Function));
  expect(req.end).toHaveBeenCalledWith(body);
  const extra=JSON.stringify({...JSON.parse(body),tools:[]});
  expect(()=>post(config.epoch,extra,signal)).toThrow();
  await writeFile(protectedFile,"# disabled");
  expect(()=>post(config.epoch,body,signal)).toThrow();
  expect(socket).toHaveBeenCalledTimes(1);
});
it("offers a timed passage for selected text that cannot be transferred intact",async()=>{
  provider.mockImplementation(async(u,i)=>{
    const data=await(await selectedFixtureTransport(u,i)).json();
    if (data.transcript && !new URL(String(u)).searchParams.has("cursor")) data.transcript[0].text="界!".repeat(15500);
    return Response.json(data);
  });
  const item=(await listed())[0];
  expect(await selectGranola(item.handle)).toMatchObject({kind:"large",modelLimit:"size"});
  expect(model).not.toHaveBeenCalled();expect(writes).toBe(0);
});
it("checks an actual ordinary pasted save as an overlap and fulfills its promise from the new selected source",async()=>{
  const {learnFromPastedConversation}=await import("../../app/relationships/actions");
  const {createManualRelationshipRecord}=await import("../relationship-record");
  const {randomUUID}=await import("node:crypto");
  const fresh=createManualRelationshipRecord("Rowan Vale");
  fresh.identities=document.relationships[0].identities;
  document.relationships[0]=fresh;
  const form=new FormData(),raw=earlier.map(t=>(t.actor==="me"?"Me: ":"Them: ")+t.text).join("\n");
  form.set("transcript",raw);form.set("interactionDate","2026-11-15");form.set("source","meeting");form.set("submissionId",randomUUID());
  const manual=vi.spyOn(await import("../interaction-inference"),"inferInteractionWithOpenAI").mockResolvedValue({
    model:"manual-fixture",extraction:extractAttributedTurns(raw).extraction,usage:{inputTokens:null,outputTokens:null,totalTokens:null}
  });
  const past=await learnFromPastedConversation(fresh.id,form);
  expect(await learnFromPastedConversation(fresh.id,form)).toEqual(past);
  expect(manual).toHaveBeenCalledTimes(1);
  const items=await listed();
  expect((await selectGranola(items[1].handle)).kind).toBe("overlap");expect(model).not.toHaveBeenCalled();
  const offer=await selectGranola(items[0].handle);if (offer.kind!=="permission") throw Error(JSON.stringify(offer));
  expect((await saveGranola(offer.handle,offer.day,true,true)).kind).toBe("saved");
  const person=document.relationships[0];
  expect(person.sources.find(s=>s.id===past.sourceId)?.source).toBe("manual");
  expect(person.actionableMemoryFeedback?.some(f=>f.sourceIds.includes(past.sourceId) && f.completionEvidence?.sourceId===person.sources.at(-1)?.id)).toBe(true);
  expect(model).toHaveBeenCalledTimes(1);
});

it("allows only one model request when two private sessions approve the same meeting concurrently",async()=>{
  const first=await offered();
  let entered!:()=>void,release!:()=>void;
  const started=new Promise<void>(resolve=>{entered=resolve;}),pending=new Promise<void>(resolve=>{release=resolve;});
  model.mockImplementationOnce(async(_epoch,body)=>{entered();await pending;return fixtureModelPost(body);});
  const saving=saveGranola(first.handle,first.day,true,true);
  await started;
  try {
    browser.cookies.clear(); // A second browser cookie jar.
    const second=await offered();
    expect((await saveGranola(second.handle,second.day,true,true)).kind).toBe("error");
    expect(writes).toBe(0);expect(model).toHaveBeenCalledTimes(1);
  } finally {release();}
  expect((await saving).kind).toBe("saved");
  expect(writes).toBe(1);expect(model).toHaveBeenCalledTimes(1);
});

it("saves two complete, paginated workshops on Rowan's timeline and preserves the earlier source on withdrawal",async()=>{
  async function choose(title:string) {
    const item=(await listed()).find(i=>i.title===title)!;
    const offer=await selectGranola(item.handle);
    if (offer.kind!=="permission") throw Error(JSON.stringify(offer));
    return offer;
  }
  const half=await choose("Listening room rehearsal");
  expect(half).toMatchObject({day:"2026-11-24",count:96,omitted:1,range:null});
  expect(model).not.toHaveBeenCalled();
  expect(await saveGranola(half.handle,half.day,true,true)).toMatchObject({kind:"saved",range:null});
  const early=document.relationships[0].sources.at(-1)!;
  expect(early.granola?.observations?.threads[0].state).toBe("On hold pending a quiet room");
  provider.mockClear();
  const full=await choose("Harbor listening workshop");
  expect(full).toMatchObject({day:"2026-11-30",count:456,omitted:2,range:null});
  const pages=()=>provider.mock.calls.filter(([url])=>String(url).includes("/transcript"));
  expect(pages()).toHaveLength(10);
  expect(model).toHaveBeenCalledTimes(1);
  expect(await saveGranola(full.handle,full.day,true,true)).toMatchObject({kind:"saved",range:null,
    takeaways:expect.arrayContaining([expect.objectContaining({value:expect.stringContaining("January")})])});
  expect(pages()).toHaveLength(30); // Review, pre-transfer and pre-write.
  const person=document.relationships[0],source=person.sources.at(-1)!;
  expect(source.observedAt).toBe(full.day);
  expect(source.granola!.spans).toHaveLength(3);
  // Independent expectations about purpose, attribution and provenance. The
  // authored response is allowed to paraphrase the reason in different words.
  const hidden=person.durableFacts.find(f=>/photograph.*after.*listening/i.test(f.value))!;
  expect(hidden.value).toMatch(/paint.*distract.*recording/i);
  expect(hidden.sourceIds).toEqual([source.id]);
  expect(source.ownerObservations?.some(o=>o.value.includes("paint"))).toBe(false);
  expect(source.granola!.spans.some(s=>s.factId===hidden.id)).toBe(true);
  expect(conversationTakeaways(person,source).some(t=>t.value===hidden.value)).toBe(false);
  const moment={...createPersonalMoment({description:"I am planning a listening class"},new Date(full.day)),homePlan:{day:"2026-12-08"}};
  const connection=selectPlanConnection([moment],[person],full.day).item;
  expect(connection?.evidence[1].href).toContain(encodeURIComponent(hidden.id));
  expect(source.granola!.spans[0].from).toContain("T17:00:00");
  expect(source.ownerObservations).toEqual([{kind:"Project",value:"a pocket sound map of the ferry walks"}]);
  expect(source.granola!.observations?.threads).toEqual([{topic:"the listening booth",state:"Might try the library room in January if available"}]);
  expect(source.granola!.observations?.promises).toEqual([{owner:"User",commitment:"bring the folding map"}]);
  expect(inspectSavedEvidence(person,source.id)?.details).toContainEqual(expect.objectContaining({label:"Promise reported at this meeting · You",value:"bring the folding map"}));
  const prep=prepareConversation(person,[],full.day);
  expect(prep.message).toContain("whether to try the library room in January if available");
  expect(prep.message).toContain("Where do things stand with the listening booth?");
  expect(prep.evidence.some(e=>e.sources.some(s=>s.id===source.id))).toBe(true);
  expect(JSON.stringify(source)).not.toMatch(/example\.test|contact omitted|booked|picture of the lock|wooden tray/i);
  expect((await selectGranola((await listed()).find(i=>i.title==="Harbor listening workshop")!.handle)).kind).toBe("saved");
  expect(model).toHaveBeenCalledTimes(2);
  const removal=await reviewGranolaRemoval(person.id,source.id);
  await removeGranolaSource(person.id,source.id,removal.version,()=>{});
  const remaining=document.relationships[0];
  expect(selectPlanConnection([moment],[remaining],full.day).item).toBeNull();
  expect(remaining.sources.some(s=>s.id===early.id)).toBe(true);
  expect(prepareConversation(remaining,[],full.day).message).toContain("the listening booth, which was on hold pending a quiet room");
  expect(remaining.sources.flatMap(s=>s.granola?.observations?.promises ?? []).some(p=>p.commitment==="bring the folding map")).toBe(false);
},15000);

it("requires a fresh protected approval even if the file and runtime agree on the old budget",async()=>{
  const legacy="1-request/8192-input/1024-output";
  vi.stubEnv("RA_PERSONAL_GRANOLA_BUDGET",legacy);
  await writeFile(protectedFile,protectedText.replace(selectedBudget,legacy));
  expect((await startGranola()).ok).toBe(false);
  expect(provider).not.toHaveBeenCalled();expect(model).not.toHaveBeenCalled();expect(writes).toBe(0);
});

it.each(["changed withheld URL","changed target","cancelled","revoked"])("stops before transfer on %s during a multi-page reread",async problem=>{
  const item=(await listed()).find(i=>i.title==="Harbor listening workshop")!;
  const offer=await selectGranola(item.handle);if (offer.kind!=="permission") throw Error(JSON.stringify(offer));
  let seen=false;
  provider.mockImplementation(async(u,i)=>{
    const res=await selectedFixtureTransport(u,i);
    if (!String(u).includes("/transcript") || new URL(String(u)).searchParams.get("cursor")!=="150") return res;
    seen=true;
    const page=await res.json();
    if (problem==="changed withheld URL") page.transcript[34].text=page.transcript[34].text.replace("/cards","/other");
    if (problem==="changed target") document.relationships[0].personLabel="New label";
    if (problem==="cancelled") await cancelGranola();
    if (problem==="revoked") await writeFile(protectedFile,"# withdrawn");
    return Response.json(page);
  });
  expect((await saveGranola(offer.handle,offer.day,true,true)).kind).toBe("error");expect(seen).toBe(true);
  expect(model).not.toHaveBeenCalled();expect(writes).toBe(0);
});

it("rejects a mismatched offered payload independently of the original receipt digest",async()=>{
  const offer=await offered();
  const {granolaSession}=await import("./session"),session=await granolaSession(),review=session.take(offer.handle);
  if (review.kind!=="review" || !review.offer) throw Error("missing review");
  review.offer.binding="0".repeat(64);
  expect((await saveGranola(offer.handle,offer.day,true,true)).kind).toBe("error");expect(model).not.toHaveBeenCalled();expect(writes).toBe(0);
});

it("offers and saves only the chosen five minutes of an oversized source",async()=>{
  provider.mockImplementation(async(u,i)=>{
    const response=await selectedFixtureTransport(u,i),url=new URL(String(u));
    if (!url.pathname.endsWith("transcript") || url.searchParams.has("from_time") || url.searchParams.has("cursor")) return response;
    const data=await response.json();
    data.transcript[0].text="界!".repeat(15500);
    return Response.json(data);
  });
  const item=(await listed()).find(i=>i.title==="Harbor listening workshop")!;
  const large=await selectGranola(item.handle);
  if (large.kind!=="large") throw Error(JSON.stringify(large));
  const view=await selectGranola(large.handle,"2026-11-30T17:55:00Z");
  if (view.kind!=="review") throw Error(JSON.stringify(view));
  expect(view.partial).toBe(true);expect(view.count).toBe(38);
  const offer=await checkGranolaEncounter(view.handle,view.day,true);
  if (offer.kind!=="permission") throw Error(JSON.stringify(offer));
  expect(offer.range).toEqual({from:"2026-11-30T17:55:00.000Z",to:"2026-11-30T18:00:00.000Z"});
  model.mockImplementationOnce(async(_epoch,body)=>{
    const {turns}=JSON.parse(JSON.parse(body).input);
    expect(turns).toHaveLength(38);expect(turns.at(-1).text).toBe("I will bring the folding map.");
    const output=await fixtureModelPost(selectedRequest("2026-11-20",workshop)).json();
    output.output[0].content[0].text=JSON.stringify({observations:[{turn:37,kind:"Promise",topic:"",value:"bring the folding map"}]});
    return Response.json(output);
  });
  expect(await saveGranola(offer.handle,offer.day,true,true)).toMatchObject({kind:"saved",range:offer.range});
  expect(document.relationships[0].sources.at(-1)?.granola?.range).toEqual(offer.range);
  expect(model).toHaveBeenCalledTimes(1);
});

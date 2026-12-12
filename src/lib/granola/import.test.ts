import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {releasePreviewRecords} from "../../../fixtures/release-preview";
import {startGranola,listGranola,checkGranolaEncounter,searchGranolaPeople,confirmGranolaPerson,previewGranolaSpeakers,selectGranola,saveGranola,cancelGranola,readGranolaPassage} from "../../app/home/granola/actions";
import {correctOwnerObservation,getRelationship,saveRelationship,saveRelationshipCadence,updateConversationReference} from "../relationship-store";
import {granolaConnection} from "./connection";
import {fixtureNote,fixtureTransport,fixtureOwner} from "./fixture";
import {GranolaReader} from "./reader";
import {inspectImport} from "./receipts";
import {validateRecordCollections} from "../../../scripts/store-collections.mjs";

const mock=vi.hoisted(()=>({cookies:new Map<string,string>(),flush:vi.fn(),transport:vi.fn<typeof fetch>(),scope:"a".repeat(64),epoch:"review-1"}));
vi.mock("next/cache",()=>({revalidatePath:(...args:unknown[])=>mock.flush(...args)}));
vi.mock("next/headers",()=>({headers:async()=>new Headers({host:"localhost:3002",origin:"http://localhost:3002"}),cookies:async()=>({get:(name:string)=>({value:mock.cookies.get(name)}),set:(n:string,v:string)=>mock.cookies.set(n,v),delete:(n:string)=>mock.cookies.delete(n)})}));
vi.mock("./connection",async original=>({...await original<typeof import("./connection")>(),granolaConnection:vi.fn()}));
const old=process.cwd();
let directory:string, personId:string;
beforeEach(async()=>{
  directory=await mkdtemp(path.join(tmpdir(),"ra-granola-"));
  process.chdir(directory);
  mock.cookies.clear();mock.scope="a".repeat(64);mock.epoch="review-1";mock.flush.mockReset();
  mock.transport.mockReset().mockImplementation(fixtureTransport);
  vi.mocked(granolaConnection).mockImplementation(()=>({scope:mock.scope,epoch:mock.epoch,fictional:true,zone:"America/Denver",
    reader:new GranolaReader(fixtureOwner,"fixture-key",mock.transport)}));
  const rowan=releasePreviewRecords()[0];
  personId=rowan.id;await saveRelationship(rowan);
});
afterEach(async()=>{vi.unstubAllEnvs();process.chdir(old);await rm(directory,{recursive:true,force:true});});
async function list(expectedPerson?:string) {
  const opened=await startGranola(expectedPerson);if (!opened.ok) throw Error(opened.message);
  const v=await listGranola("",undefined,opened.challenge);
  if (v.kind!=="list") throw Error(JSON.stringify(v));
  return v.items;
}
it("refuses another person's matched meeting before requesting their transcript",async()=>{
  const [item]=await list(randomUUID());
  const result=await selectGranola(item.handle);
  expect(result).toMatchObject({kind:"error",message:expect.stringContaining("different person")});
  expect(mock.transport.mock.calls.some(([url])=>String(url).includes("/transcript"))).toBe(false);
});
async function reviewed() {
  const [item]=await list();
  const v=await selectGranola(item.handle);
  if (v.kind!=="review") throw Error(JSON.stringify(v));
  return v;
}
describe("Granola server actions through the shared fictional store",()=>{
  it("commits one scoped receipt, distinct actors and date across concurrent retries and a lost response",async()=>{
    const review=await reviewed();
    expect(review.count).toBe(4);
    expect((await saveGranola(review.handle,review.day,false,false)).kind).toBe("error");
    mock.flush.mockImplementationOnce(()=>{throw Error("reply lost");});
    const transcriptReads=()=>mock.transport.mock.calls.filter(([url])=>String(url).includes("/transcript")).length;
    expect(transcriptReads()).toBe(2);
    const results=await Promise.all([saveGranola(review.handle,review.day,false,true),saveGranola(review.handle,review.day,false,true)]);
    expect(results.map(r=>r.kind).sort()).toEqual(["error","saved"]);
    expect(transcriptReads()).toBe(4);
    const r=(await getRelationship(personId))!, sources=r.sources.filter(s=>s.granola);
    expect(sources).toHaveLength(1);
    expect(r.lastInteractionAt).toBe("2026-11-20");
    expect(sources[0].ownerObservations).toContainEqual({kind:"Plan",value:"visit the workshop"});
    const store=await readFile(path.join(directory,".data/relationships.json"),"utf8");
    expect(store).not.toMatch(/I enjoy making lanterns\.|fixture-key|Workshop catch-up/);
    await correctOwnerObservation(personId,sources[0].id,sources[0].ownerObservations![0],"I plan to visit the museum.");
    const [item]=await list();
    expect((await selectGranola(item.handle))).toMatchObject({kind:"saved",takeaways:expect.arrayContaining([{label:"Your plan",value:"visit the museum"}])});
    expect(await updateConversationReference(personId,sources[0].id,"","https://notes.example.test/d/x")).toBe(false);
  });
  it("holds an earlier manual meeting, stale page selection, changed transcript and account switches",async()=>{
    const items=await list();
    expect((await selectGranola(items[1].handle)).kind).toBe("overlap");
    const review=await reviewed();
    expect((await selectGranola(items[0].handle)).kind).toBe("error");
    mock.transport.mockImplementation(async(u,i)=>{
      const response=await fixtureTransport(u,i);
      if (!new URL(String(u)).pathname.endsWith(fixtureNote)) return response;
      const page=await response.json();page.updated_at="2026-11-24T03:00:00Z";return Response.json(page);
    });
    expect(await saveGranola(review.handle,review.day,false,true)).toMatchObject({kind:"error",message:expect.stringMatching(/changed/)});
    mock.epoch="new-account";mock.scope="b".repeat(64);
    expect((await saveGranola(review.handle,review.day,false,true)).kind).toBe("error");
    expect((await getRelationship(personId))!.sources.some(s=>s.granola)).toBe(false);
  });
  it("checks current content, speaker, entitlement, claim and binding on every passage read",async()=>{
    const review=await reviewed();
    await saveGranola(review.handle,review.day,false,true);
    const person=(await getRelationship(personId))!, source=person.sources.find(s=>s.granola)!;
    const receipt=source.granola!,claim=receipt.spans[0].claim;
    expect((await readGranolaPassage(personId,source.id,claim)).text).toBe("I enjoy making lanterns.");
    expect((await readGranolaPassage(personId,source.id,"unknown")).text).toBe("");
    for (const status of [401,403,404,410]) {
      mock.transport.mockResolvedValueOnce(new Response(null,{status}));
      expect((await readGranolaPassage(personId,source.id,claim)).text).toBe("");
    }
    mock.transport.mockImplementation(async(u,i)=>{
      const response=await fixtureTransport(u,i);
      if (!new URL(String(u)).pathname.endsWith("transcript")) return response;
      const page=await response.json();page.transcript[0].speaker.attribution="me";return Response.json(page);
    });
    expect((await readGranolaPassage(personId,source.id,claim)).text).toBe("");
    mock.scope="b".repeat(64);
    expect((await readGranolaPassage(personId,source.id,claim)).text).toBe("");
    const input={scope:receipt.scope,noteId:fixtureNote,version:receipt.version,personId,email:"rowan@example.test",day:source.observedAt,digest:"changed"};
    expect(inspectImport({relationships:[person],captures:[],connectionJourneys:[]},input,"2026-12-06").kind).toBe("overlap");
    const doc={relationships:[person]};
    validateRecordCollections(doc);
    for (const altered of [{...receipt,relationshipId:randomUUID()},{...receipt,text:"raw"},{...receipt,url:"https://example.test/d/unknown"},
      {...receipt,spans:[{...receipt.spans[0],to:"invalid"}]}]) {
      expect(()=>validateRecordCollections({relationships:[{...person,sources:[{...source,granola:altered}]}]})).toThrow();
    }
    expect(()=>validateRecordCollections({relationships:[{...person,sources:[source,{...source,id:"granola:"+randomUUID()}]}]})).toThrow();
  });
  it("stops cancelled reviews and never accepts a caller-supplied provider ID as a selection",async()=>{
    const review=await reviewed();
    await cancelGranola();
    expect((await saveGranola(review.handle,review.day,false,true)).kind).toBe("error");
    expect((await selectGranola(fixtureNote)).kind).toBe("error");
    const real=await vi.importActual<typeof import("./connection")>("./connection");
    expect(()=>real.granolaConnection({NODE_ENV:"test",RA_DATASET_MODE:"fictional",RA_PERSONAL_GRANOLA_ENABLED:"yes",RA_RELEASE_PREVIEW:"fictional"})).toThrow();
  });
});

it("reviews a deliberately selected timed passage after an oversized meeting and holds a changed range",async()=>{
  const original=fixtureTransport;
  mock.transport.mockImplementation(async(u,i)=>{
    const result=await original(u,i),url=new URL(String(u));
    if (!url.pathname.endsWith("transcript") || url.searchParams.has("from_time") || url.searchParams.has("cursor")) return result;
    const body=await result.json();body.transcript[0].text="x".repeat(80_000);return Response.json(body);
  });
  const [meeting]=await list();
  const large=await selectGranola(meeting.handle);
  if (large.kind!=="large") throw Error(JSON.stringify(large));
  const view=await selectGranola(large.handle,"2026-11-20T17:00:00Z");
  if (view.kind!=="review") throw Error(JSON.stringify(view));
  expect(view.partial).toBe(true);
  expect((await saveGranola(view.handle,view.day,true,true)).kind).toBe("saved");
  const [again]=await list();
  const next=await selectGranola(again.handle);
  if (next.kind!=="large") throw Error(JSON.stringify(next));
  const changed=await selectGranola(next.handle,"2026-11-20T17:01:00Z");
  if (changed.kind!=="review") throw Error(JSON.stringify(changed));
  expect((await saveGranola(changed.handle,changed.day,true,true)).kind).toBe("overlap");
  await cancelGranola();
  const source=(await getRelationship(personId))!.sources.find(s=>s.granola)!;
  const calls=mock.transport.mock.calls.length;
  expect((await readGranolaPassage(personId,source.id,source.granola!.spans[0].claim)).message).toMatch(/disconnected/);
  expect(mock.transport.mock.calls.length).toBe(calls);
});

it("requires a date and speaker confirmation for untimed diarized dialogue and stores no exact passage",async()=>{
  mock.transport.mockImplementation(async(u,i)=>{
    const res=await fixtureTransport(u,i);
    if (!new URL(String(u)).pathname.endsWith("transcript")) return res;
    const page=await res.json();
    for (const t of page.transcript) {delete t.speaker.name; delete t.start_time; delete t.end_time;}
    return Response.json(page);
  });
  const review=await reviewed();
  expect(review).toMatchObject({day:"",needsSpeaker:true,scheduledDay:"2026-11-20"});
  expect((await saveGranola(review.handle,"2026-11-20",false,true)).kind).toBe("error");
  expect((await saveGranola(review.handle,"",true,true)).kind).toBe("error");
  expect((await saveGranola(review.handle,"2026-11-20",true,true)).kind).toBe("saved");
  const r=await getRelationship(personId);
  expect(r!.sources.find(s=>s.granola)?.granola).toMatchObject({spans:[],speakerReview:"confirmed-pair"});
});

it("withholds an ambiguous identity before transcript retrieval",async()=>{
  const duplicate=releasePreviewRecords()[0];
  await saveRelationship(duplicate);
  const [item]=await list();
  const blocked=await selectGranola(item.handle);
  expect(blocked).toMatchObject({kind:"error",message:expect.stringContaining("unique")});
  expect(mock.transport.mock.calls.every(([url])=>!String(url).includes("/transcript"))).toBe(true);
});

it("invalidates an in-flight read on disconnect and expires an idle review without a further provider read",async()=>{
  let review=await reviewed();
  let release!:()=>void,started!:()=>void;
  const paused=new Promise<void>(resolve=>{release=resolve;});
  const entered=new Promise<void>(resolve=>{started=resolve;});
  mock.transport.mockImplementationOnce(async(u,i)=>{started();await paused;return fixtureTransport(u,i);});
  const saving=saveGranola(review.handle,review.day,false,true);
  await entered;
  await cancelGranola();
  release();
  expect((await saving).kind).toBe("error");
  expect((await getRelationship(personId))!.sources.some(s=>s.granola)).toBe(false);
  review=await reviewed();
  const calls=mock.transport.mock.calls.length;
  vi.useFakeTimers();
  try {
    vi.setSystemTime(Date.now()+601_000);
    expect((await saveGranola(review.handle,review.day,false,true)).kind).toBe("error");
    expect(mock.transport.mock.calls.length).toBe(calls);
  } finally {vi.useRealTimers();}
});

it("removes a reviewed source locally after disconnect, preserves corrections, and requires fresh consent for re-import",async()=>{
  vi.stubEnv("NODE_ENV","development");vi.stubEnv("RA_DATASET_MODE","fictional");vi.stubEnv("RA_STORAGE_BACKEND","json");
  try {
    const r=await reviewed();await saveGranola(r.handle,r.day,false,true);
    const person=(await getRelationship(personId))!, source=person.sources.find(s=>s.granola)!;
    const {reviewRemoval,confirmRemoval,cancelRemoval}=await import("../../app/home/granola/removal-actions");
    const file=path.join(directory,".data/relationships.json");
    const raw=()=>readFile(file,"utf8");
    const review=async()=>{const value=await reviewRemoval(personId,source.id);if (!value.ok) throw Error(value.message);return value;};
    const before=await raw(),cancelled=await review();await cancelRemoval(cancelled.handle);
    expect((await confirmRemoval(cancelled.handle)).ok).toBe(false);expect(await raw()).toBe(before);
    const expired=await review();
    vi.useFakeTimers();vi.setSystemTime(Date.now()+301_000);
    try {expect((await confirmRemoval(expired.handle)).ok).toBe(false);} finally {vi.useRealTimers();}
    expect(await raw()).toBe(before);
    const stale=await review();
    await correctOwnerObservation(personId,source.id,source.ownerObservations![0],"I plan to visit the museum.");
    const corrected=await raw();
    expect((await confirmRemoval(stale.handle)).ok).toBe(false);expect(await raw()).toBe(corrected);
    await cancelGranola();
    const calls=mock.transport.mock.calls.length;
    const final=await review();
    expect(final.review.kept).toContain("Your correction · visit the museum");
    const results=await Promise.all([confirmRemoval(final.handle),confirmRemoval(final.handle)]);
    expect(results.filter(v=>v.ok)).toHaveLength(1);
    expect(await raw()).not.toMatch(/making lanterns|visit the workshop|not_fictional00001|send the catalog/);
    expect(await raw()).toContain("visit the museum");expect(mock.transport.mock.calls).toHaveLength(calls);
    expect((await readGranolaPassage(personId,source.id,source.granola!.spans[0].claim)).text).toBe("");
    expect((await saveGranola(r.handle,r.day,false,true)).kind).toBe("error");
    const fresh=await reviewed();expect((await saveGranola(fresh.handle,fresh.day,false,true)).kind).toBe("saved");
    expect((await confirmRemoval(final.handle)).ok).toBe(false);
    expect((await getRelationship(personId))!.sources.filter(s=>s.granola)).toHaveLength(1);
  } finally {vi.unstubAllEnvs();}
});

it("recognizes an attributable fulfillment and withdraws only that outcome after removal",async()=>{
  const {saveInferredConversation,reviewGranolaRemoval,removeGranolaSource}=await import("../relationship-store");
  const {extractAttributedTurns}=await import("../meeting-observations");
  const {extraction}=extractAttributedTurns("Me: I will send the agenda.");
  await saveInferredConversation(personId,extraction,{id:"pasted:"+randomUUID(),source:"manual",label:"Earlier promise",observedAt:"2026-11-10"});
  mock.transport.mockImplementation(async(u,i)=>{
    const res=await fixtureTransport(u,i);
    if (!String(u).includes("/transcript")) return res;
    const body=await res.json();
    for (const t of body.transcript) if (t.text==="I will send the catalog.") t.text="I sent the agenda.";
    return Response.json(body);
  });
  const r=await reviewed();expect((await saveGranola(r.handle,r.day,false,true)).kind).toBe("saved");
  const saved=(await getRelationship(personId))!, source=saved.sources.find(s=>s.granola)!;
  expect(saved.actionableMemoryFeedback).toContainEqual(expect.objectContaining({disposition:"Done",completionEvidence:{sourceId:source.id,observedAt:r.day}}));
  const selected=await reviewGranolaRemoval(personId,source.id);
  expect(selected.review.uncertain).toContain("send the agenda");
  const file=path.join(directory,".data/relationships.json"),before=await readFile(file,"utf8");
  const lock=file+".lock";const {mkdir,rmdir}=await import("node:fs/promises");
  await mkdir(lock);
  try {await expect(removeGranolaSource(personId,source.id,selected.version,()=>{})).rejects.toThrow(/locked/);}
  finally {await rmdir(lock);}
  expect(await readFile(file,"utf8")).toBe(before);
  let guards=0;
  await expect(removeGranolaSource(personId,source.id,selected.version,()=>{
    if (++guards===3) throw Error("Expired at commit");
  })).rejects.toThrow(/Expired at commit/);
  expect(await readFile(file,"utf8")).toBe(before);
  await removeGranolaSource(personId,source.id,selected.version,()=>{});
  const remaining=(await getRelationship(personId))!;
  expect(remaining.actionableMemoryFeedback).toContainEqual(expect.objectContaining({originalText:"send the agenda",disposition:"Outcome unknown after source removal"}));
  expect(remaining.openLoops.some(l=>l.commitment==="send the agenda")).toBe(false);
  expect(JSON.stringify(remaining)).not.toContain(source.id);
});
it("rechecks attribution and attendee binding at the end of a passage and rejects lost or invalid cookies",async()=>{
  const r=await reviewed();await saveGranola(r.handle,r.day,false,true);
  const s=(await getRelationship(personId))!.sources.find(s=>s.granola)!, claim=s.granola!.spans[0].claim;
  let noteReads=0;
  mock.transport.mockImplementation(async(u,i)=>{
    const res=await fixtureTransport(u,i);
    if (!new URL(String(u)).pathname.endsWith(fixtureNote) || ++noteReads!==2) return res;
    const body=await res.json();body.attendees[1].name="Another fictional speaker";return Response.json(body);
  });
  expect((await readGranolaPassage(personId,s.id,claim)).text).toBe("");
  const calls=mock.transport.mock.calls.length;
  mock.cookies.clear();
  expect((await readGranolaPassage(personId,s.id,claim)).text).toBe("");
  mock.cookies.set("ra-granola-review","invented");
  expect((await readGranolaPassage(personId,s.id,claim)).text).toBe("");
  expect(mock.transport.mock.calls.length).toBe(calls);
});

it("reads only the explicitly confirmed diarized actor and rechecks a rotated connection before disclosure",async()=>{
  mock.transport.mockImplementation(async(u,i)=>{
    const res=await fixtureTransport(u,i);
    if (!String(u).includes("/transcript")) return res;
    const body=await res.json();
    for (const turn of body.transcript) delete turn.speaker.name;
    return Response.json(body);
  });
  const r=await reviewed();expect(r.needsSpeaker).toBe(true);
  expect((await saveGranola(r.handle,r.day,false,true)).kind).toBe("error");
  expect((await saveGranola(r.handle,r.day,true,true)).kind).toBe("saved");
  const source=(await getRelationship(personId))!.sources.find(s=>s.granola)!;
  const claim=source.granola!.spans[0].claim;
  expect((await readGranolaPassage(personId,source.id,claim)).text).toBe("I enjoy making lanterns.");
  const original=mock.transport.getMockImplementation()!;
  let reads=0;
  mock.transport.mockImplementation(async(u,i)=>{
    const res=await original(u,i);
    if (new URL(String(u)).pathname.endsWith(fixtureNote) && ++reads===2) mock.epoch="rotated";
    return res;
  });
  expect((await readGranolaPassage(personId,source.id,claim)).text).toBe("");
});

it("uses the grant-free private rehearsal for a missing attendee list and dates through retention, replay and removal",async()=>{
  vi.stubEnv("NODE_ENV","development");vi.stubEnv("RA_DATASET_MODE","fictional");vi.stubEnv("RA_STORAGE_BACKEND","json");
  vi.stubEnv("RA_RELEASE_PREVIEW","fictional");vi.stubEnv("RA_GRANOLA_IMPORT_FIXTURE","selected-import");
  vi.stubEnv("OPENAI_API_KEY","never-use-this-fixture");
  const real=await vi.importActual<typeof import("./connection")>("./connection");
  vi.mocked(granolaConnection).mockImplementation(real.granolaConnection);
  const external=vi.spyOn(globalThis,"fetch").mockRejectedValue(Error("unexpected external request"));
  try {
    const original=(await getRelationship(personId))!;
    const choose=async()=>{
      const opened=await startGranola();if (!opened.ok) throw Error(opened.message);
      const page=await listGranola("2025-05-01",undefined,opened.challenge);
      if (page.kind!=="list") throw Error(JSON.stringify(page));
      const choice=await selectGranola(page.items[0].handle);
      if (choice.kind!=="choice") throw Error(JSON.stringify(choice));
      expect(choice.suggested).toBe("Rowan Vale");
      const search=await searchGranolaPeople(choice.handle,"Rowan");
      if (!search.ok) throw Error(search.message);
      const person=search.items[0];
      expect(await confirmGranolaPerson(choice.handle,"unlisted",person.revision)).toMatchObject({kind:"error"});
      const review=await confirmGranolaPerson(choice.handle,person.id,person.revision);
      if (review.kind!=="review") throw Error(JSON.stringify(review));
      return review;
    };
    const r=await choose();
    expect(r).toMatchObject({needsSpeaker:true,day:"",timedDay:"",scheduledDay:""});
    expect(await previewGranolaSpeakers(r.handle)).toMatchObject({ok:true,other:"I enjoy making lanterns."});
    expect((await saveGranola(r.handle,"2025-04-02",false,true)).kind).toBe("error");
    expect((await checkGranolaEncounter(r.handle,"2025-04-02",true)).kind).toBe("checked");
    expect(await getRelationship(personId)).toEqual(original);
    expect((await saveGranola(r.handle,"2025-04-02",true,true)).kind).toBe("saved");
    const saved=(await getRelationship(personId))!;
    const source=saved.sources.find(s=>s.granola)!;
    expect(source.granola).toMatchObject({correspondentReview:"owner-confirmed",encounterDateReview:"owner-confirmed",speakerReview:"confirmed-pair",spans:[]});
    expect(saved.identities).toEqual(original.identities);
    const raw=await readFile(path.join(directory,".data/relationships.json"),"utf8");
    expect(raw).not.toMatch(/I enjoy making lanterns|never-use-this-fixture|Spring studio visit/);
    expect((await saveGranola((await choose()).handle,"2025-04-02",true,true)).kind).toBe("saved");
    expect(await getRelationship(personId)).toEqual(saved);
    const {reviewRemoval,confirmRemoval}=await import("../../app/home/granola/removal-actions");
    const removal=await reviewRemoval(personId,source.id);
    if (!removal.ok) throw Error(removal.message);
    expect((await confirmRemoval(removal.handle)).ok).toBe(true);
    expect((await getRelationship(personId))!.identities).toEqual(original.identities);
    expect((await getRelationship(personId))!.sources).toEqual(original.sources);
    expect(external).not.toHaveBeenCalled();
  } finally {external.mockRestore();}
});

it.each(["word spacing","speaker","attendee","owner","title","creation","version","unavailable"])(
  "rejects a fresh %s change before extraction or a write",async change=>{
    const r=await reviewed();
    const before=await getRelationship(personId);
    mock.transport.mockImplementation(async(u,i)=>{
      const res=await fixtureTransport(u,i),body=await res.json();
      if (body.transcript) {
        if (change==="unavailable") return new Response("private provider message",{status:403});
        if (change==="word spacing") body.transcript[0].text+=" ";
        if (change==="speaker") body.transcript[0].speaker.name="Different speaker";
      }
      if (body.object==="note") {
        if (change==="attendee") body.attendees=[body.attendees[1]];
        if (change==="owner") body.owner.email="different@example.test";
        if (change==="title") body.title+=" updated";
        if (change==="creation") body.created_at="2026-11-22T02:00:00Z";
        if (change==="version") body.updated_at="2026-11-25T02:00:00Z";
      }
      return Response.json(body);
    });
    const extraction=vi.spyOn(await import("../meeting-observations"),"extractAttributedTurns");
    try {
      const result=await saveGranola(r.handle,r.day,false,true);
      expect(result.kind).toBe("error");
      expect(JSON.stringify(result)).not.toContain("private provider message");
      expect(extraction).not.toHaveBeenCalled();
      expect(await getRelationship(personId)).toEqual(before);
    } finally {extraction.mockRestore();}
  });

it("rejects a changed target revision or a newly matched contact at commit",async()=>{
  const review=await reviewed();
  const before=(await getRelationship(personId))!;
  await saveRelationshipCadence(personId,180);
  expect((await saveGranola(review.handle,review.day,false,true)).kind).toBe("error");
  expect((await getRelationship(personId))!.sources).toEqual(before.sources);
  expect(()=>inspectImport({relationships:[before],captures:[],connectionJourneys:[]},{
    scope:mock.scope,noteId:fixtureNote,version:"v",personId,email:"rowan@example.test",confirmedName:"Rowan Vale",
    day:review.day,digest:"test"},review.day)).toThrow(/email now matches/);
});

it("offers ambiguous first names for explicit selection and withholds inconsistent speakers even under one diarization label",async()=>{
  const second=releasePreviewRecords()[0];
  await saveRelationship({...second,personLabel:"Rowan Snow",identities:[]});
  let conflict=false;
  mock.transport.mockImplementation(async(u,i)=>{
    const body=await (await fixtureTransport(u,i)).json();
    if (body.attendees) body.attendees=[body.owner];
    for (const t of body.transcript ?? []) if (t.speaker.attribution==="them")
      t.speaker.name=conflict && t.text.includes("exhibit") ? "Another visitor" : "Rowan";
    return Response.json(body);
  });
  const [item]=await list();
  const choice=await selectGranola(item.handle);
  if (choice.kind!=="choice") throw Error(JSON.stringify(choice));
  expect(choice.suggested).toBe("");
  const search=await searchGranolaPeople(choice.handle,"Rowan");if (!search.ok) throw Error(search.message);
  expect(search.items.map(p=>p.label).sort()).toEqual(["Rowan Snow","Rowan Vale"]);
  conflict=true;
  expect((await selectGranola(item.handle)).kind).toBe("error");
  expect((await getRelationship(personId))!.sources.some(s=>s.granola)).toBe(false);
});

it("revocation during the atomic commit leaves independent relationship data untouched",async()=>{
  const r=await reviewed(),original=await getRelationship(personId);
  let reads=0;
  mock.transport.mockImplementation(async(u,i)=>{
    if (new URL(String(u)).pathname.endsWith(fixtureNote) && ++reads===3) return new Response("private sentinel",{status:401});
    return fixtureTransport(u,i);
  });
  expect(await saveGranola(r.handle,r.day,false,true)).toMatchObject({kind:"error",message:expect.stringMatching(/revoked/)});
  expect(await getRelationship(personId)).toEqual(original);
  const calls=mock.transport.mock.calls.length;
  expect((await saveGranola(r.handle,r.day,false,true)).kind).toBe("error");
  expect(mock.transport.mock.calls).toHaveLength(calls);
});

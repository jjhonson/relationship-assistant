import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {randomUUID} from "node:crypto";
import {releasePreviewRecords} from "../../../fixtures/release-preview";
import {listGranola,selectGranola,saveGranola,cancelGranola,readGranolaPassage} from "../../app/home/granola/actions";
import {correctOwnerObservation,getRelationship,saveRelationship,updateConversationReference} from "../relationship-store";
import {granolaConnection} from "./connection";
import {fixtureNote,fixtureTransport,fixtureOwner} from "./fixture";
import {GranolaReader} from "./reader";
import {inspectImport} from "./receipts";
import {validateRecordCollections} from "../../../scripts/store-collections.mjs";

const mock=vi.hoisted(()=>({cookies:new Map<string,string>(),flush:vi.fn(),transport:vi.fn<typeof fetch>(),scope:"a".repeat(64),epoch:"review-1"}));
vi.mock("next/cache",()=>({revalidatePath:(...args:unknown[])=>mock.flush(...args)}));
vi.mock("next/headers",()=>({cookies:async()=>({get:(name:string)=>({value:mock.cookies.get(name)}),set:(n:string,v:string)=>mock.cookies.set(n,v),delete:(n:string)=>mock.cookies.delete(n)})}));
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
afterEach(async()=>{process.chdir(old);await rm(directory,{recursive:true,force:true});});
async function list() {
  const v=await listGranola("");
  if (v.kind!=="list") throw Error(JSON.stringify(v));
  return v.items;
}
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
    expect(transcriptReads()).toBe(2);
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

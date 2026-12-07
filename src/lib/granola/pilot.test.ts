import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {mkdtemp,mkdir,rm,writeFile,readFile} from "node:fs/promises";
import {tmpdir} from "node:os";
import path from "node:path";
import {releasePreviewRecords} from "../../../fixtures/release-preview";
import {personalPilotSettings,issuePilotGrant,reservePilotGrant} from "../../../scripts/granola-pilot-grant.mjs";
import {fixtureOwner,fixtureTransport,fixtureNote} from "./fixture";
import * as config from "./pilot-connection";
import {granolaConnection} from "./connection";
import {privateGranolaGet} from "./transport";
import {startPilot,listPilot,previewPilot,closePilot} from "../../app/home/granola/pilot-actions";
import {listGranola,saveGranola,selectGranola,readGranolaPassage} from "../../app/home/granola/actions";
import {reviewRemoval,confirmRemoval} from "../../app/home/granola/removal-actions";
import {inspectGranolaImport,listRelationships,commitGranolaImport,removeGranolaSource} from "../relationship-store";
import {inferInteractionWithOpenAI} from "../interaction-inference";

const mock=vi.hoisted(()=>({jar:new Map<string,string>(),headers:new Headers(),set:vi.fn()}));
vi.mock("next/headers",()=>({headers:async()=>mock.headers,cookies:async()=>({get:(k:string)=>({value:mock.jar.get(k)}),set:(k:string,v:string,o:unknown)=>{mock.jar.set(k,v);mock.set(o);}})}));
vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("./transport",()=>({privateGranolaGet:vi.fn()}));
vi.mock("../interaction-inference",()=>({inferInteractionWithOpenAI:vi.fn()}));
vi.mock("../relationship-store",async original=>({...await original<typeof import("../relationship-store")>(),
  listRelationships:vi.fn(),inspectGranolaImport:vi.fn(),commitGranolaImport:vi.fn(),removeGranolaSource:vi.fn()}));

const old=process.cwd(),makeConfig=config.pilotConnection;
const simulated=()=>({...process.env,VITEST:""});
const send=vi.mocked(privateGranolaGet);
async function arm(){await issuePilotGrant(personalPilotSettings(simulated()).epoch);}
async function open(){
  const r=await startPilot();if(!r.ok) throw Error(r.message);return r.challenge;
}
async function listing(){
  await arm();const challenge=await open(),r=await listPilot(challenge,"");
  if (!r.ok) throw Error(r.message);
  return {challenge,page:r,handle:r.items[0].handle};
}
let dir:string;
beforeEach(async()=>{
  dir=await mkdtemp(path.join(tmpdir(),"ra-pilot-test-"));process.chdir(dir);
  await mkdir(".data",{mode:0o700});await writeFile(".data/personal.env","# isolated fictional placeholder",{mode:0o600});
  const env={NODE_ENV:"production",CODESPACES:"true",NEXT_TELEMETRY_DISABLED:"1",RA_STORAGE_BACKEND:"supabase",RA_DATASET_MODE:"personal",RA_PERSONAL_DATA_ENABLED:"yes",
    RA_PERSONAL_GRANOLA_PILOT:"read-only",RA_PERSONAL_GRANOLA_OWNER:fixtureOwner,RA_PERSONAL_GRANOLA_CONNECTION_ID:"fixture-business",RA_PERSONAL_GRANOLA_KEY:"fixture-only",
    RA_PERSONAL_SUPABASE_URL:"https://fictional.supabase.co",RA_PERSONAL_SUPABASE_SECRET_KEY:"sb_secret_fixture",RA_DB_OWNER_ID:"11111111-1111-4111-8111-111111111111",RA_PERSONAL_DB_OWNER_ID:"22222222-2222-4222-8222-222222222222"};
  for(const [k,v] of Object.entries(env))vi.stubEnv(k,v);
  vi.spyOn(config,"pilotConnection").mockImplementation(()=>makeConfig(simulated()));
  vi.clearAllMocks();mock.jar.clear();mock.headers=new Headers({host:"localhost:3001",origin:"http://localhost:3001","sec-fetch-site":"same-origin"});
  send.mockReset().mockImplementation(fixtureTransport);
  const person=releasePreviewRecords()[0];
  vi.mocked(listRelationships).mockReset().mockResolvedValue([person]);
  vi.mocked(inspectGranolaImport).mockResolvedValue({kind:"overlap",person,label:"private local source title"});
});
afterEach(async()=>{
  expect(inferInteractionWithOpenAI).not.toHaveBeenCalled();
  expect(commitGranolaImport).not.toHaveBeenCalled();
  expect(removeGranolaSource).not.toHaveBeenCalled();
  await closePilot();vi.restoreAllMocks();vi.unstubAllEnvs();process.chdir(old);await rm(dir,{recursive:true,force:true});
});
it("rejects default, previews, legacy flags, other profiles, unapproved scopes and unsafe tracing",()=>{
  for(const overrides of [{RA_PERSONAL_GRANOLA_PILOT:""},{VITEST:"1"},{NODE_ENV:"test" as const},{RA_RELEASE_PREVIEW:"fictional"},{RA_GRANOLA_PILOT_FIXTURE:"yes"},
    {RA_DATASET_MODE:"fictional"},{RA_PERSONAL_GRANOLA_OWNER:""},{RA_PERSONAL_GRANOLA_CONNECTION_ID:""},{RA_PERSONAL_GRANOLA_KEY:""},
    {RA_PERSONAL_DB_OWNER_ID:process.env.RA_DB_OWNER_ID},{NODE_DEBUG:"http"},{NEXT_TELEMETRY_DISABLED:"0"}])
    expect(()=>makeConfig({...simulated(),RA_PERSONAL_GRANOLA_ENABLED:"yes",RA_PERSONAL_GRANOLA_MODEL_APPROVED:"yes",OPENAI_API_KEY:"fixture",...overrides})).toThrow();
  expect(()=>granolaConnection(simulated())).toThrow();expect(send).not.toHaveBeenCalled();
});
it("requires loopback origin and returned Secure cookie plus challenge before listing; reserves one local grant across processes",async()=>{
  await arm();
  mock.headers.set("origin","https://app.example.test");expect((await startPilot()).ok).toBe(false);
  mock.headers.set("origin","http://localhost:3001");
  const token=await open();expect(mock.set).toHaveBeenCalledWith(expect.objectContaining({httpOnly:true,secure:true,sameSite:"strict",path:"/home/granola"}));
  const original=mock.jar.get("ra-granola-pilot")!;mock.jar.clear();expect((await listPilot(token,"")).ok).toBe(false);
  mock.jar.set("ra-granola-pilot",original);expect((await listPilot("forged","")).ok).toBe(false);
  expect(send).not.toHaveBeenCalled();
  expect((await listPilot(token,"")).ok).toBe(true);
  const second=await open();expect((await listPilot(second,"")).ok).toBe(false);expect(send).toHaveBeenCalledTimes(1);
  await arm();const epoch=personalPilotSettings(simulated()).epoch;
  const reservations=await Promise.allSettled([reservePilotGrant(epoch),reservePilotGrant(epoch)]);
  expect(reservations.filter(r=>r.status==="fulfilled")).toHaveLength(1);
});
it("reads one confirmed owned conversation, with explicit pagination, a generic duplicate indicator and a bounded opt-in excerpt",async()=>{
  const {challenge,page}=await listing();
  expect(page.items).toHaveLength(2);expect(page.next).toBeTruthy();expect(send).toHaveBeenCalledTimes(1);
  expect((await previewPilot(challenge,page.items[0].handle,false,true)).ok).toBe(false);
  expect((await previewPilot(challenge,fixtureNote,true,true)).ok).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
  const next=await listPilot(challenge,"",page.next);if(!next.ok) throw Error(next.message);
  expect(next.next).toBe("");expect(next.items.map(item=>item.title)).toEqual(["Spring studio visit"]);
  expect((await previewPilot(challenge,page.items[0].handle,true,true)).ok).toBe(false);
  const results=await Promise.all([previewPilot(challenge,next.items[0].handle,true,true),previewPilot(challenge,next.items[0].handle,true,true)]);
  expect(results.filter(r=>r.ok)).toHaveLength(1);const r=results.find(r=>r.ok)!;
  expect(r).toMatchObject({day:"2025-04-02",zone:"America/Denver",count:4,timed:4,person:"Rowan Vale",hasLink:true,excerpt:{text:"I enjoy making lanterns."}});
  expect(JSON.stringify(r)).not.toMatch(/private local source title|I will send|not_fictional|https:/);
  expect(r.duplicate).toMatch(/possible saved/);
  expect(send.mock.calls.every(([u,i])=>i?.method==="GET" && i.cache==="no-store" && i.redirect==="error" && new URL(String(u)).origin==="https://public-api.granola.ai")).toBe(true);
  const calls=send.mock.calls.length;expect((await previewPilot(challenge,next.items[0].handle,true,true)).ok).toBe(false);
  expect((await listPilot(await open(),"")).ok).toBe(false);expect(send).toHaveBeenCalledTimes(calls);
});
it("cannot reach legacy import, historical evidence, removal or model transfer with a real pilot handle",async()=>{
  const {challenge,handle}=await listing();
  vi.stubEnv("OPENAI_API_KEY","unused-fixture");vi.stubEnv("RA_PERSONAL_GRANOLA_MODEL_APPROVED","yes");vi.stubEnv("RA_PERSONAL_GRANOLA_ENABLED","yes");
  expect((await listGranola("")).kind).toBe("error");expect((await selectGranola(handle)).kind).toBe("error");
  expect((await saveGranola(handle,"2026-11-20",true,true)).kind).toBe("error");
  expect((await readGranolaPassage("person",handle,"claim")).text).toBe("");
  expect((await reviewRemoval("person",handle)).ok).toBe(false);expect((await confirmRemoval(handle)).ok).toBe(false);
  expect(send).toHaveBeenCalledTimes(1);
  const r=await previewPilot(challenge,handle,true,false);
  expect(r).toMatchObject({ok:true,excerpt:null});
  expect(JSON.stringify(r)).not.toMatch(/I enjoy|I will send|I led/);
});
it.each(["403","429","malformed","owner","version","identity","speaker","oversized","repeated cursor"])("ends a failed %s selection without permitting a retry",async problem=>{
  const {challenge,handle}=await listing();
  if(problem==="identity") vi.mocked(listRelationships).mockResolvedValue([...releasePreviewRecords(),releasePreviewRecords()[0]]);
  send.mockImplementation(async(u,i)=>{
    const res=await fixtureTransport(u,i);
    if(problem==="403"||problem==="429")return new Response(null,{status:Number(problem)});
    const data=await res.json();
    if(problem==="malformed")delete data.updated_at;
    if(data.object==="note" && problem==="owner")data.owner.email="other@example.test";
    if(data.object==="note" && problem==="version")data.updated_at="2026-11-30T12:00:00Z";
    if(data.transcript && problem==="speaker")data.transcript[0].speaker={source:"microphone",attribution:"them"};
    if(data.transcript && problem==="oversized")data.transcript[0].text="x".repeat(80_000);
    if(data.transcript && problem==="repeated cursor"){data.hasMore=true;data.cursor="2";}
    return Response.json(data);
  });
  const r=await previewPilot(challenge,handle,true,true);expect(r.ok).toBe(false);
  const calls=send.mock.calls.length;
  if(["403","429","malformed","owner","version","identity"].includes(problem))expect(calls).toBe(2);
  expect((await previewPilot(challenge,handle,true,true)).ok).toBe(false);
  expect(send.mock.calls.length).toBe(calls);
});
it("expires unused sessions, cancels in-flight metadata reads and invalidates review after key or account rotation",async()=>{
  for(const [key,value] of [["RA_PERSONAL_GRANOLA_KEY","rotated-fixture"],["RA_PERSONAL_GRANOLA_CONNECTION_ID","other-fixture"]]){
    const {challenge,handle}=await listing(),calls=send.mock.calls.length;vi.stubEnv(key,value);
    expect((await previewPilot(challenge,handle,true,true)).ok).toBe(false);expect(send.mock.calls.length).toBe(calls);
  }
  const expired=await listing();vi.spyOn(Date,"now").mockReturnValueOnce(Date.now()+310_000);
  expect((await previewPilot(expired.challenge,expired.handle,true,false)).ok).toBe(false);
  const {challenge,handle}=await listing();
  let entered!:()=>void,release!:()=>void;
  const reading=new Promise<void>(r=>{entered=r;}),paused=new Promise<void>(r=>{release=r;});
  send.mockImplementationOnce(async(u,i)=>{entered();await paused;return fixtureTransport(u,i);});
  const pending=previewPilot(challenge,handle,true,true);await reading;await closePilot(challenge);release();
  expect((await pending).ok).toBe(false);
  const actual=await vi.importActual<typeof import("../relationship-store")>("../relationship-store");
  await expect(actual.removeGranolaSource("unknown","unknown","",()=>{})).rejects.toThrow(/read-only/);
  expect(await readFile(".data/personal.env","utf8")).toBe("# isolated fictional placeholder");
});

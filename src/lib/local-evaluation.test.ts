import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { mkdir, mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { experiencedPerson } from "../../fixtures/connected-context";
import { evaluationCases } from "../../fixtures/personal-evaluation-cases";
import { checkEvaluation, issueEvaluation, revokeEvaluation } from "../../scripts/local-evaluation-grant.mjs";
import { createPersonalMoment } from "./personal-moment";
import { decideEvaluation, evaluationEnabled, openEvaluation } from "./local-evaluation-session";
import { evaluationFactsAtSource, selectedEvaluation } from "./local-evaluation";
import { savedEvidenceHref } from "./attention-evidence";
import { finishSelectedEvaluation, reviewSelectedEvidence } from "../app/moments/evaluation-actions";

vi.mock("../../scripts/local-evaluation-revision.mjs",()=>({evaluationBuild:"a".repeat(40)}));
const browser = vi.hoisted(()=>({headers:new Headers(),jar:new Map<string,string>()}));
vi.mock("next/headers",()=>({headers:async()=>browser.headers,cookies:async()=>({
  get:(k:string)=>({value:browser.jar.get(k)}),set:(k:string,v:string)=>browser.jar.set(k,v),
})}));

const today = "2026-12-09", now = new Date(today+"T15:00:00Z");
const cwd = process.cwd();
let root:string;
const first = () => experiencedPerson("Fenn Vale","Built dry stone walls for a community garden",now);
function setup() {
  const person = first(), moment = createPersonalMoment({description:"I need help with dry stone walls"},now);
  const document = {version:1,raDatasetPurpose:"personal",relationships:[person],moments:[moment]};
  let revision = 7;
  const gateway = vi.fn(async (url:string,init:RequestInit) => {
    expect(url).toEqual("https://example.supabase.co/rest/v1/rpc/ra_store_read");
    expect(JSON.parse(String(init.body))).toEqual({p_owner_id:process.env.RA_PERSONAL_DB_OWNER_ID});
    return Response.json({revision,document});
  });
  vi.stubGlobal("fetch",gateway);
  const ref = {personId:person.id,sourceId:person.sources.at(-1)!.id,factId:person.durableFacts[0].id};
  const link = savedEvidenceHref(ref.personId,ref.sourceId,"fact:"+ref.factId);
  const open = (code:string,links=[link]) => openEvaluation(code,moment.id,today,links);
  return {ref,person,moment,document,gateway,link,open,bump:()=>revision++};
}
beforeEach(async()=>{
  vi.useFakeTimers({toFake:["Date"]});
  vi.setSystemTime(now);
  root = await mkdtemp(join(tmpdir(),"evaluation-test-"));
  await mkdir(join(root,".data"),{mode:0o700});
  process.chdir(root);
  for (const [k,v] of Object.entries({NODE_ENV:"production",CODESPACES:"true",NEXT_TELEMETRY_DISABLED:"1",
    RA_DATASET_MODE:"personal",RA_STORAGE_BACKEND:"supabase",RA_PERSONAL_DATA_ENABLED:"yes",
    RA_PERSONAL_LOCAL_EVALUATION:"selected-v1",RA_PERSONAL_EVALUATION_REVISION:"a".repeat(40),
    RA_PERSONAL_SUPABASE_URL:"https://example.supabase.co",RA_PERSONAL_SUPABASE_SECRET_KEY:"sb_secret_fixture_only",
    RA_DB_OWNER_ID:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",RA_PERSONAL_DB_OWNER_ID:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"})) vi.stubEnv(k,v);
  browser.headers = new Headers({host:"localhost:3001",origin:"http://localhost:3001"});
  browser.jar.clear();
});
afterEach(async()=>{
  process.chdir(cwd);
  await rm(root,{recursive:true,force:true});
  vi.useRealTimers();vi.unstubAllGlobals();vi.unstubAllEnvs();
});
it.each([["RA_PERSONAL_LOCAL_EVALUATION",""],["RA_PERSONAL_EVALUATION_REVISION","c".repeat(40)],["NODE_ENV","development"],
  ["RA_DATASET_MODE","fictional"],["CODESPACES","false"],["RA_CONNECTED_CONTEXT_FIXTURE","yes"],["RA_PERSONAL_DATA_ENABLED",""]])(
  "rejects direct review with %s=%s before storage access",async(k,v)=>{
    const {open,gateway}=setup();
    vi.stubEnv(k,v);
    expect(evaluationEnabled()).toBe(false);
    await expect(issueEvaluation()).rejects.toThrow();
    await expect(open("x".repeat(32))).rejects.toThrow();
    expect(gateway).not.toHaveBeenCalled();
});
it("requires a one-use terminal grant, exact same-origin session and handle, even for direct server actions",async()=>{
  const {moment,link,gateway,document}=setup(), original=structuredClone(document);
  const form=new FormData();
  form.set("code","x".repeat(32));form.set("day",today);form.set("evidence",link);
  expect(await reviewSelectedEvidence(moment.id,form)).toBeNull();
  form.set("code",await issueEvaluation());
  browser.headers.set("origin","https://example.test");
  expect(await reviewSelectedEvidence(moment.id,form)).toBeNull();
  browser.headers.set("origin","http://localhost:3001");
  expect(gateway).not.toHaveBeenCalled();
  const offer=await reviewSelectedEvidence(moment.id,form);
  expect(offer?.observations[0].value).toContain("stone walls");
  expect(await reviewSelectedEvidence(moment.id,form)).toBeNull();
  const cookie="ra_local_plan_review",session=browser.jar.get(cookie)!;
  browser.jar.set(cookie,"other");
  expect(await finishSelectedEvaluation(offer!.handle,true)).toEqual({ok:false});
  browser.jar.set(cookie,session);
  expect(await finishSelectedEvaluation("stale-tab",true)).toEqual({ok:false});
  const race=await Promise.all([finishSelectedEvaluation(offer!.handle,true),finishSelectedEvaluation(offer!.handle,true)]);
  expect(race.filter(r=>r.ok && r.item?.evidence.length===2)).toHaveLength(1);
  expect(await finishSelectedEvaluation(offer!.handle,true)).toEqual({ok:false});
  expect(document).toEqual(original);
  expect(gateway).toHaveBeenCalledTimes(2);
});
it.each(["revision","correction","removed source","removed person","removed plan","revoked","expired","wrong owner","wrong dataset","withdrawn","read failure"])(
  "closes spent permission on %s",async change=>{
    const s=setup(), code=await issueEvaluation(), {session,offer}=await s.open(code);
    if(change==="revision") s.bump();
    if(change==="correction") s.person.durableFacts[0].value="Corrected";
    if(change==="removed source") s.person.sources.pop();
    if(change==="removed person") s.document.relationships=[];
    if(change==="removed plan") s.document.moments=[];
    if(change==="revoked") await revokeEvaluation();
    if(change==="expired") vi.setSystemTime(+now+601_000);
    if(change==="wrong owner") vi.stubEnv("RA_PERSONAL_DB_OWNER_ID","cccccccc-cccc-4ccc-8ccc-cccccccccccc");
    if(change==="wrong dataset") vi.stubEnv("RA_PERSONAL_SUPABASE_URL","https://fictional.supabase.co");
    if(change==="read failure") s.gateway.mockRejectedValueOnce(Error());
    if(change==="withdrawn") expect(await decideEvaluation(session,offer.handle,false)).toBeNull();
    await expect(decideEvaluation(session,offer.handle,true)).rejects.toThrow();
    await expect(s.open(code)).rejects.toThrow();
});
it("atomically consumes competing reviews, closes on failures either side of ticket consumption",async()=>{
  const {open,gateway}=setup(), code=await issueEvaluation();
  await expect(open("x".repeat(32))).rejects.toThrow();
  const opened=await Promise.allSettled([open(code),open(code)]);
  expect(opened.filter(r=>r.status==="fulfilled")).toHaveLength(1);
  const state=JSON.parse(await readFile(".data/local-evaluation.used","utf8"));
  expect(Object.keys(state).sort()).toEqual(["scope","ticket","until"]);
  expect(JSON.stringify(state)).not.toContain(code);
  await revokeEvaluation();
  await expect(checkEvaluation(state)).rejects.toThrow();
  gateway.mockRejectedValueOnce(Error());
  const next=await issueEvaluation();
  await expect(open(next)).rejects.toThrow();
  await expect(open(next)).rejects.toThrow();
});
it("withholds the response when revoked while the store read is in flight",async()=>{
  const s=setup(), {session,offer}=await s.open(await issueEvaluation());
  s.gateway.mockImplementationOnce(async()=>{
    await revokeEvaluation();
    return Response.json({revision:7,document:s.document});
  });
  await expect(decideEvaluation(session,offer.handle,true)).rejects.toThrow();
});
it("matches only approved observations and refuses a swapped source or ambiguous person",()=>{
  const s=setup(), other=experiencedPerson("Lee Finch","Built dry stone walls around a school garden",now);
  s.document.relationships.push(other);
  const select=(refs=[s.ref])=>selectedEvaluation(s.document,{momentId:s.moment.id,day:today,observations:refs},today);
  const second={personId:other.id,sourceId:other.sources.at(-1)!.id,factId:other.durableFacts[0].id};
  expect(select([s.ref,second]).assess()).toBeNull();
  expect(select([s.ref]).assess()?.relationshipId).toBe(s.person.id);
  expect(()=>select([{...s.ref,sourceId:second.sourceId}])).toThrow();
  // Any hidden retrieval of an unselected person's facts or sources fails this test.
  Object.defineProperty(s.moment,"reflection",{get(){throw Error("unapproved reflection");}});
  Object.defineProperty(s.moment,"url",{get(){throw Error("unapproved URL");}});
  Object.defineProperty(other,"durableFacts",{get(){throw Error("broad read");}});
  Object.defineProperty(other,"sources",{get(){throw Error("broad read");}});
  expect(select().assess()?.relationshipId).toBe(s.person.id);
  other.personLabel=s.person.personLabel;
  expect(()=>select()).toThrow();
});
it("measures varied labeled controls through the selected observation projection",()=>{
  const missed:string[]=[],spurious:string[]=[];
  for (const [plan,value,observed,useful] of evaluationCases) {
    const p=experiencedPerson("Ash Field",value,new Date(observed+"T14:00:00Z"));
    const m=createPersonalMoment({description:plan},now);
    const result=selectedEvaluation({version:1,relationships:[p],moments:[m]},{momentId:m.id,day:today,
      observations:[{personId:p.id,sourceId:p.sources.at(-1)!.id,factId:p.durableFacts[0].id}]},today);
    if (useful && !result.assess()) missed.push(plan);
    if (!useful && result.assess()) spurious.push(plan);
  }
  expect({missed,spurious}).toEqual({missed:["I want to fix a flat on my pushbike","I plan to teach beginners to read the night sky"],
    spurious:["I'm organizing a school book exchange"]});
});

it("uses the personal read RPC for a stronger second candidate, a quiet control and a legacy record without support",async()=>{
  const s=setup(), second=experiencedPerson("Linn Day","Built dry stone garden walls on a hillside",now);
  s.document.relationships.push(second);
  const links=[s.link,savedEvidenceHref(second.id,second.sources.at(-1)!.id,"fact:"+second.durableFacts[0].id)];
  s.moment.description="I need help with hillside dry stone walls";
  const selected=await s.open(await issueEvaluation(),links);
  expect((await decideEvaluation(selected.session,selected.offer.handle,true))?.relationshipId).toBe(second.id);
  await revokeEvaluation();
  s.moment.description="I want to organize a book exchange";
  const control=await s.open(await issueEvaluation(),links);
  expect(await decideEvaluation(control.session,control.offer.handle,true)).toBeNull();
  await revokeEvaluation();
  const source=s.person.sources.at(-1)!;
  expect(evaluationFactsAtSource(s.person,source.id,today)).toHaveLength(1);
  delete source.pastedObservations;
  expect(evaluationFactsAtSource(s.person,source.id,today)).toEqual([]);
  await expect(s.open(await issueEvaluation())).rejects.toThrow();
});

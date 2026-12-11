import { afterEach, expect,it,vi } from "vitest";
import { connectionCases } from "../../fixtures/connection-judgment-cases";
import { experiencedPerson } from "../../fixtures/connected-context";
import { createPersonalMoment } from "./personal-moment";
import { selectPlanConnection } from "./connected-plan";
import { interpretTrigger,retrieveConnections } from "./connection-judgment";
import { offerFictionalJudgment } from "./connection-judgment-review";

const now=new Date("2026-12-09T12:00:00Z"),today="2026-12-09";
const plan=(description:string)=>({...createPersonalMoment({description},now),homePlan:{day:"2026-12-14"}});
afterEach(()=>vi.unstubAllEnvs());
it("measures independent labels, including known missed paraphrases, against both retrieval and the local decision",()=>{
  const missed:string[]=[],spurious:string[]=[],retrieved:string[]=[];
  for(const [group,description,value,useful] of connectionCases){
    const person=experiencedPerson(group+" Reviewer",value,now),trigger=interpretTrigger(description);
    if(trigger && retrieveConnections(trigger,[person],today).candidates.length) retrieved.push(description);
    const item=selectPlanConnection([plan(description)],[person],today).item;
    if(useful && !item) missed.push(description);
    if(!useful && item) spurious.push(description);
  }
  expect(spurious).toEqual([]);
  expect(missed).toEqual(["I'll be in the Portuguese capital next week","I'm hosting an evening about talking pictures"]);
  expect(retrieved).toEqual(connectionCases.filter(row=>row[3] && !missed.includes(row[1])).map(row=>row[1]));
});
it("retains enduring evidence across a later job change and refuses an unclear identity, tie or changed source",()=>{
  const m=plan("I want to rebuild bicycle wheels"),old=new Date("2018-05-15T12:00:00Z");
  const p=experiencedPerson("Alba Finch","Rebuilt bicycle wheels for a touring cooperative",old);
  p.sources.push({id:"title",source:"manual",label:"Current role",observedAt:today,contactAssertion:{field:"Title",value:"Chef",confirmedAt:now.toISOString()}});
  const choose=()=>selectPlanConnection([m],[p],today).item;
  expect(choose()?.observedAt).toBe("2018-05-15");
  expect(selectPlanConnection([m],[p,experiencedPerson("Lark Moss",p.durableFacts[0].value,old)],today).item).toBeNull();
  p.personLabelAuthority="inferred-unverified";
  expect(choose()).toBeNull();
  delete p.personLabelAuthority;
  p.sources.splice(1,1);
  expect(choose()).toBeNull();
});
it("withholds a different activity on the same object, a third-party plan, a private identifier and a namesake",()=>{
  const fix=plan("I need help to repair a bicycle wheel");
  const p=experiencedPerson("Vale West","Recorded bicycle wheels for a documentary",now);
  expect(selectPlanConnection([fix],[p],today).item).toBeNull();
  const other=experiencedPerson("Vale West","Rebuilt bicycle wheels for a touring cooperative",now);
  expect(selectPlanConnection([fix],[other],today).item).toBeTruthy();
  expect(selectPlanConnection([fix],[p,other],today).item).toBeNull();
  expect(interpretTrigger("My neighbor is heading to Lisbon")).toBeNull();
  expect(interpretTrigger("I want to repair bicycle wheels, call 303 555 0100")).toBeNull();
  expect(interpretTrigger("I am going to repair a bicycle wheel")?.destination).toBeNull();
});
it("requires an explicit single use review and validates the response against current, grounded candidates",async()=>{
  vi.stubEnv("NODE_ENV","development");vi.stubEnv("RA_CONNECTED_CONTEXT_FIXTURE","yes");vi.stubEnv("RA_DATASET_MODE","fictional");
  vi.stubEnv("RA_STORAGE_BACKEND","json");vi.stubEnv("RA_RELEASE_PREVIEW","fictional");
  const person=experiencedPerson("Lark Moss","Built a ceramic kiln in a community studio",now), scope={moments:[plan("I need help with a ceramic kiln")],people:[person],today};
  const offer=()=>offerFictionalJudgment(()=>scope)!;
  let active=offer();
  const mock=vi.fn(async(body:string)=>{
    expect(body).not.toMatch(/Lark Moss|pasted:|example\.test/);
    expect(JSON.parse(body)).toMatchObject({store:false,max_output_tokens:128});
    return JSON.stringify({choice:"c0",reason:"practical-experience"});
  });
  expect(await active.interpret("wrong",mock)).toBeNull();
  expect(mock).not.toHaveBeenCalled();
  const judged=await active.interpret(active.fingerprint,mock);
  expect(selectPlanConnection(scope.moments,scope.people,today,()=>judged!).item?.relationshipId).toBe(person.id);
  expect(await active.interpret(active.fingerprint,mock)).toBeNull();
  expect(mock).toHaveBeenCalledOnce();
  for(const answer of [{choice:"c8",reason:"practical-experience"},{choice:"c0",reason:"local-knowledge"},{choice:"c0",reason:"practical-experience",quote:"trust me"}]){
    active=offer();expect(await active.interpret(active.fingerprint,async()=>JSON.stringify(answer))).toBeNull();
  }
  active=offer();
  expect(await active.interpret(active.fingerprint,async body=>{scope.moments=[];return mock(body);})).toBeNull();
  vi.stubEnv("RA_DATASET_MODE","personal");expect(offer).toThrow(/isolated/);
});

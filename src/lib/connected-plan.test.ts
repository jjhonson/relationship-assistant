import { expect,it } from "vitest";
import { lisbonGuide } from "../../fixtures/connected-context";
import { createManualRelationshipRecord } from "./relationship-record";
import { createPersonalMoment } from "./personal-moment";
import { selectPlanConnection, connectedPreview, eligiblePlanDay, type HomePlan } from "./connected-plan";

const today="2026-12-09", now=new Date(today+"T12:00:00Z");
const plan=()=>({...createPersonalMoment({description:"My trip to Lisboa"},now),homePlan:{day:"2026-12-16"} as HomePlan});
it("requires future authority and two independent dated sources; alias match is inspectable",()=>{
  const guide=lisbonGuide(now), moment=plan();
  const match=selectPlanConnection([moment],[guide],today);
  expect(match.item?.topic).toMatch(/Lisbon/);
  expect(match.item?.evidence.map(e=>e.id)).toEqual([moment.id,"pasted:tram-workshop"]);
  expect(selectPlanConnection([moment],[guide],today)).toEqual(match);
  expect(selectPlanConnection([{...moment,homePlan:undefined,consideration:"consider-people"}],[guide],today).item).toBeNull();
  expect(connectedPreview({NODE_ENV:"production",RA_DATASET_MODE:"personal",RA_CONNECTED_CONTEXT_FIXTURE:"yes"})).toBe(false);
  expect(eligiblePlanDay("2026-02-30",today)).toBe(false);
});
it.each(["past","far future","missing source","other city","tourist","work address","sparse","cancelled wording",
  "stale","private third party","ambiguous speaker","changed skill","changed role","ambiguous match","unresolved person","unsupported synonym"])("stays quiet for %s",scenario=>{
  const m=plan(), p=lisbonGuide(now), people=[p], f=p.durableFacts[0], s=p.sources.at(-1)!;
  if(scenario==="past") m.homePlan.day="2026-11-15";
  if(scenario==="far future") m.homePlan.day="2027-02-15";
  if(scenario==="missing source") p.sources.pop();
  if(scenario==="other city") m.description="I plan to visit Lima";
  if(scenario==="tourist") f.value="Visited Lisbon on vacation";
  if(scenario==="work address") f.value="Works at Lisbon Square";
  if(scenario==="sparse") p.durableFacts=[];
  if(scenario==="cancelled wording") m.description="I cancelled my trip to Lisbon";
  if(scenario==="stale") s.observedAt=f.lastObservedAt="2025-01-01";
  if(scenario==="private third party") f.value="A client maps step-free routes between Lisbon tram stops";
  if(scenario==="ambiguous speaker") s.speakerAttribution="uncertain";
  if(scenario==="changed skill") {s.observedAt=f.lastObservedAt="2026-12-01"; p.durableFacts.push({...f,value:"Left the mapping team",lastObservedAt:today});}
  if(scenario==="changed role") s.contactAssertion={field:"Title",value:"Editor",confirmedAt:now.toISOString()};
  if(scenario==="ambiguous match") people.push(lisbonGuide(now));
  if(scenario==="unresolved person") p.personLabelAuthority="inferred-unverified";
  if(scenario==="unsupported synonym") m.description="I booked a weekend in the Portuguese capital";
  expect(selectPlanConnection([m],people,today).item).toBeNull();
});
it("binds suppression to the reviewed plan and treats snooze as a temporary decision",()=>{
  const p=lisbonGuide(now), m=plan();
  const basis=selectPlanConnection([m],[p],today).item!.basisId;
  for(const decision of ["acted","incorrect","not-relevant","later"] as const) {
    m.homePlan.feedback={basis,decision,day:today};
    expect(selectPlanConnection([m],[p],today).item).toBeNull();
  }
  expect(selectPlanConnection([m],[p],"2026-12-12").item).toBeTruthy();
  m.homePlan.day="2026-12-14";
  expect(selectPlanConnection([m],[p],today).item?.basisId).not.toBe(basis);
  expect(p.lastInteractionAt).toBeNull();
});
it.each([20,100,250])("visits %i people once and judges one candidate",count=>{
  const people=Array.from({length:count-1},(_,i)=>createManualRelationshipRecord("Person "+i));
  people.push(lisbonGuide(now));
  expect(selectPlanConnection([plan()],people,today).work).toEqual({people:count,judgments:1});
});

it("binds grouped feedback to all distinct people and their current evidence",async()=>{
  const {selectHomePlanConnections}=await import("./connected-plan");
  const {connectedContextFixture}=await import("../../fixtures/connected-context");
  const people=connectedContextFixture(now).relationships;
  const m={...plan(),description:"I'm organizing a neighborhood seed exchange."};
  const project=()=>selectHomePlanConnections([m],people,today).item;
  const item=project()!;
  expect(item.people?.map(p=>p.label).sort()).toEqual(["Inez Hart","Sylva Reed"]);
  m.homePlan.feedback={basis:item.basisId,day:today,decision:"not-relevant"};
  expect(project()).toBeNull();
  people.find(p=>p.personLabel==="Sylva Reed")!.durableFacts=[];
  expect(project()?.people?.map(p=>p.label)).toEqual(["Inez Hart"]);
});

import {connectedContextFixture,experiencedPerson} from "./connected-context";
import {captureLocalDay} from "../src/lib/capture-calendar";
import {makeConnectionJourney,addConnectionEvent} from "../src/lib/connection-journey";
import {createPersonalMoment} from "../src/lib/personal-moment";

/** Disposable scenario. Provider grants start empty and every reported event is invented. */
export function workspaceReviewFixture(now=new Date()){
  const base=connectedContextFixture(now);
  const before=(days:number)=>new Date(now.getTime()-days*86400000);
  const today=captureLocalDay(now.toISOString());
  const birthday=new Intl.DateTimeFormat("en-US",{month:"long",day:"numeric",timeZone:"UTC"}).format(new Date(captureLocalDay(before(-2).toISOString())+"T12:00:00Z"));
  const person=experiencedPerson("Mara Wren",birthday,before(36));
  const fact=person.durableFacts[0],source=person.sources.at(-1)!;
  fact.category="Personal";fact.label="Birthday";
  source.label="Spring workshop conversation";
  source.pastedObservations!.facts=[{category:fact.category,label:fact.label,value:birthday}];
  base.relationships.push(person);
  base.relationships.find(p=>p.personLabel==="Perrin Ash")!.contactCadenceDays=30;
  const plan=createPersonalMoment({description:"I'm organizing a neighborhood seed exchange.",consideration:"consider-people"},before(1));
  plan.homePlan={day:captureLocalDay(before(-3).toISOString())};
  base.moments.push(plan,createPersonalMoment({declaration:"objective",description:"Learn how other neighborhoods run garden workshops."},before(10)),
    createPersonalMoment({declaration:"preference",description:"I prefer a short note before a call."},before(7)));
  const rowan=base.relationships[0];
  let journey=makeConnectionJourney(rowan.id,"Workshop listening exercises",{},before(15));
  for(const [days,kind,summary] of [[14,"prepared","Prepared questions for the workshop."],[10,"sent","Sent my workshop questions."],[3,"interaction_occurred","We discussed a listening exercise."]] as const){
    journey=addConnectionEvent(journey,{kind,happenedOn:captureLocalDay(before(days).toISOString()),summary,outcome:""},today,before(days)).journey;
  }
  return {...base,connectionJourneys:[journey]};
}

import {expect,it} from "vitest";
import {experiencedPerson} from "../../fixtures/connected-context";
import {upcomingBirthday,cadenceStarter} from "./maintenance-opportunity";
import {selectHomeOpportunities} from "./home-view";
import {homeOpportunityToken,applyHomeOpportunityFeedback,homeDismissalReceipt,applyHomeDismissalFollowup} from "./home-opportunity-feedback";

it("recurs over the year boundary, checks its source and undoes a single birthday dismissal",()=>{
  const person=experiencedPerson("Mara Wren","January 2",new Date("2026-09-03T12:00:00Z"));
  const fact=person.durableFacts[0], source=person.sources.at(-1)!;
  fact.category="Personal";fact.label="Birthday";
  source.pastedObservations!.facts=[{label:fact.label,category:fact.category,value:fact.value}];
  const today="2026-12-29";
  const item=selectHomeOpportunities([person],"Owner",1,today)[0];
  expect(item.kind).toBe("birthday");
  const token=homeOpportunityToken(person,item);
  const after=applyHomeOpportunityFeedback(person,token,"dismiss","Owner",today);
  expect(upcomingBirthday(after,today)).toBeNull();
  expect(upcomingBirthday(after,"2027-12-29")?.day).toBe("2028-01-02");
  const receipt=homeDismissalReceipt(person,after,token,"Owner",today);
  expect(upcomingBirthday(applyHomeDismissalFollowup(after,receipt,"undo","Owner",today),today)?.day).toBe("2027-01-02");
  expect(person.lastInteractionAt).toBeNull();
  person.durableFacts.push({...fact,id:"conflict",value:"January 3"});
  expect(upcomingBirthday(person,today)).toBeNull();
  person.durableFacts.pop();
  source.uncertainInteractionDate=true;
  expect(upcomingBirthday(person,today)).toBeNull();
});
it("offers a grounded cadence question only while the dated thread remains supported",()=>{
  const person=experiencedPerson("Arlo Lake","Built trail maps",new Date("2026-09-03T12:00:00Z"));
  const source=person.sources.at(-1)!;
  const thread={id:"visit",topic:"Trip to the coast",state:"Planning a trip next week",sourceIds:[source.id],lastObservedAt:source.observedAt,whyItMatters:"",nextChangeSignal:""};
  person.activeThreads=[thread];
  source.pastedObservations!.topics=[{topic:thread.topic,state:thread.state}];
  expect(cadenceStarter(person,"2026-10-03")?.question).toMatch(/trip/i);
  expect(cadenceStarter(person,"2027-10-03")).toBeNull();
  source.pastedObservations!.topics=[];
  expect(cadenceStarter(person,"2026-10-03")).toBeNull();
});

it("requires a Granola claim span for the exact birthday wording and person",async()=>{
  const {factKey}=await import("./granola/meeting");
  const person=experiencedPerson("Robin Pine","December 15",new Date("2026-11-10T12:00:00Z"));
  const fact=person.durableFacts[0],source=person.sources.at(-1)!;
  fact.category="Personal";fact.label="Birthday";
  delete source.pastedObservations;
  source.granola={scope:"fiction",noteId:"fiction",relationshipId:person.id,version:"v1",importedAt:source.observedAt,
    digest:"fiction",speakerReview:"named-pair",range:null,url:null,spans:[{from:"",to:"",claim:factKey(fact),turn:"fiction",factId:fact.id}]};
  expect(upcomingBirthday(person,"2026-12-11")?.day).toBe("2026-12-15");
  fact.value="December 14";
  expect(upcomingBirthday(person,"2026-12-11")).toBeNull();
  fact.value="December 15";
  source.granola.relationshipId="different";
  expect(upcomingBirthday(person,"2026-12-11")).toBeNull();
});

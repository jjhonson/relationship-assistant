import {expect,it} from "vitest";
import {connectedContextFixture} from "./connected-context";
import {introductionOptions,possibleIntroduction} from "../src/lib/private-introduction";

it("withdraws the real review if either selected source changes or lacks a supported benefit",()=>{
  const day="2026-12-09", {relationships}=connectedContextFixture(new Date(day+"T18:00:00Z"));
  const [a,b]=introductionOptions(relationships,day);
  const result=()=>possibleIntroduction(relationships,a,b,day);
  expect(result()).toEqual(possibleIntroduction(relationships,b,a,day));
  expect(result()?.sides).toHaveLength(2);
  expect(possibleIntroduction(relationships,a,b,"2027-02-12")).toBeNull();
  const p=relationships.find(p=>p.id===a.personId)!, source=p.sources.find(s=>s.id===a.sourceId)!;
  source.speakerAttribution="uncertain";
  expect(result()).toBeNull();
  delete source.speakerAttribution;
  const prior=p.durableFacts[0].value;
  p.durableFacts[0].value="Likes talking about a garden";
  expect(result()).toBeNull();
  p.durableFacts[0].value=prior;
  p.sources=p.sources.filter(s=>s.id!==source.id);
  expect(result()).toBeNull();
});

it("can match a stated need to a contributor who has no reciprocal need",()=>{
  const day="2026-12-09", {relationships}=connectedContextFixture(new Date(day+"T18:00:00Z"));
  const options=introductionOptions(relationships,day);
  const need=options.find(o=>o.label.startsWith("Mira Elm"))!;
  const expert=options.find(o=>o.label.startsWith("Sylva Reed"))!;
  const result=possibleIntroduction(relationships,need,expert,day);
  expect(result?.sides.find(s=>s.personId===expert.personId)).toMatchObject({need:undefined,experience:expect.stringContaining("seed exchange")});
  expect(possibleIntroduction(relationships,expert,expert,day)).toBeNull();
});

// Original design regression. Two owner-selected people, two complementary needs.
// Private evidence locators can justify an owner review, never a message.
type Offer={person:string;need:string;experience:string;source:string;allowReview:boolean};
function reviewPair(a:Offer,b:Offer,handled:Set<string>) {
  const key=JSON.stringify([a.person,b.person].sort());
  if (a.person===b.person || handled.has(key) || !a.source || !b.source || !a.allowReview || !b.allowReview ||
      a.need!==b.experience || b.need!==a.experience) return null;
  return {key,action:"review privately",sources:[a.source,b.source]};
}
it("requires complementary evidence on both sides, keeps the pair private and remembers reverse-order decisions",()=>{
  const a={person:"Luz",need:"record tram-stop audio descriptions",experience:"audit step-free tram routes",source:"workshop-12",allowReview:true};
  const b={person:"Rowan",need:"audit step-free tram routes",experience:"record tram-stop audio descriptions",source:"studio-8",allowReview:true};
  const result=reviewPair(a,b,new Set())!;
  expect(result.action).toBe("review privately");
  expect(reviewPair(b,a,new Set([result.key]))).toBeNull();
  expect(reviewPair(a,{...b,experience:"likes trams"},new Set())).toBeNull();
  expect(reviewPair(a,{...b,allowReview:false},new Set())).toBeNull();
  expect(reviewPair(a,{...b,source:""},new Set())).toBeNull();
});

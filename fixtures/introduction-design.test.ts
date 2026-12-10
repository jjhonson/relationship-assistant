import {expect,it} from "vitest";

// Design example only. Two owner-selected people, two complementary needs.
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

import {expect,it} from "vitest";
import {newCaptureEvent} from "./capture";
import {discoverySuggestion} from "./deliberate-discovery";
it("offers one intentionally unassigned dated note without guessing identity",()=>{
  const note=newCaptureEvent("I met Neri Lark for the first time at the workshop.",null);
  expect(discoverySuggestion([note],[],"extend",[])).toMatchObject({id:note.id,name:"Neri Lark"});
  expect(discoverySuggestion([note],[],"rekindle",[])).toBeNull();
  expect(discoverySuggestion([note],["Neri Finch"],"extend",[])).toBeNull();
  expect(discoverySuggestion([note],[],"extend",[note.id])).toBeNull();
  expect(discoverySuggestion([{...note,contextRelationshipId:"someone"}],[],"extend",[])).toBeNull();
});

it("recognizes a capitalized opening verb without guessing lowercase name boundaries",()=>{
  const note = newCaptureEvent("Met Marlowe for the first time at the garden workshop.", null);
  expect(discoverySuggestion([note],[],"extend",[])).toMatchObject({name:"Marlowe"});
});

import { describe, expect, it } from "vitest";
import { createManualRelationshipRecord, mergeInteractionIntoRelationship } from "./relationship-record";
import { extractAttributedTurns } from "./meeting-observations";
import { prepareConversation } from "./dialogue-recall";
import { planFollowUp } from "./conversation-plans";

const empty = createManualRelationshipRecord("Aster Bay");
function conversation(text:string, day:string, record=empty) {
  const {extraction} = extractAttributedTurns(text);
  return mergeInteractionIntoRelationship(record,extraction,{id:"pasted:fixture-"+day,source:"manual",observedAt:day,label:"Fictional discussion"},new Date("2026-12-16T18:00:00Z"));
}
describe("relative plans in conversation preparation", () => {
  it("anchors next week to the attributed discussion and leaves the outcome open", () => {
    const plan = conversation("Me: Good to see you.\nThem: I’m going to the coast next week.","2026-11-27");
    expect(plan.openLoops).toEqual([]);
    expect(plan.activeThreads).toHaveLength(1);
    const prepare = (day:string) => prepareConversation(plan,[],day).message;
    expect(prepare("2026-11-29")).toContain("How are plans for the trip to the coast coming along?");
    expect(prepare("2026-12-02")).toContain("How are things looking for the trip to the coast?");
    expect(prepare("2026-12-07")).toContain("the following week");
    expect(prepare("2026-12-07")).toContain("Did the trip to the coast go ahead?");
    expect(prepare("2026-12-07")).not.toMatch(/open promise|completed|did go ahead/i);
    expect(planFollowUp("Time away","I'm going to the coast next week.","2026-12-30","2027-01-03")).toContain("coming along");
  });
  it("uses explicit later changes and completion, and keeps a booking separate from departure", () => {
    const plan = conversation("Them: I'm going to the coast next week.","2026-11-27");
    for (const [update,question] of [["I postponed my trip to the coast.","change of plans"],["I got back from my trip to the coast.","What stood out"]]) {
      const changed = conversation("Them: "+update,"2026-12-03",plan);
      expect(changed.activeThreads).toHaveLength(1);
      expect(changed.activeThreads[0].sourceIds).toHaveLength(2);
      expect(prepareConversation(changed,[],"2026-12-10").message).toContain(question);
      expect(prepareConversation(changed,[],"2026-12-10").message).not.toContain("go ahead?");
    }
    for (const state of ["Planning to book the cabin trip next week", "Planning the trip next week or next month", "The trip was originally planned for 2026-11-29"]) {
      expect(planFollowUp("Cabin trip",state,"2026-11-27","2026-12-10")).not.toContain("go ahead?");
    }
    for (const state of ["The visit may have been postponed", "Not sure they completed the trip", "A cancellation was possible if the trip was rescheduled"]) {
      expect(planFollowUp("Coast trip",state,"2026-11-27","2026-12-10")).toBe("How are things looking for the Coast trip?");
    }
    const ambiguous=conversation("Them: Imagine I'm going to the coast next week.","2026-11-27");
    expect(ambiguous.activeThreads).toEqual([]);
    expect(prepareConversation(empty,[],"2026-12-10").message).toContain("don’t have a specific topic");
  });
});

describe("supported outcomes in preparation", () => {
  const plan = conversation("Them: I'm going to the coast next month.","2026-12-19");
  const prep = (state:string) => prepareConversation({...plan,activeThreads:plan.activeThreads.map(t => ({...t,state}))},[],"2027-01-15").message;
  it.each(["Probably completed the trip","Likely completed the trip","Apparently completed the trip",
    "Reportedly completed the trip","A friend said they completed the trip","If they completed the trip",
    "They have not completed the trip","They seem to have completed the trip","Wondering if they returned from the trip",
    "They completed the trip planning checklist","They completed the trip proposal","Did not go if the flight was delayed"])("leaves the outcome open for %s", state => {
    expect(prep(state)).not.toContain("What stood out");
    expect(prep(state)).toMatch(/How are things|How are plans/);
  });
  it("keeps explicit completion and changes of plan distinct", () => {
    expect(prep("They returned from the trip.")).toContain("What stood out");
    expect(prep("Postponed the trip.")).toContain("change of plans");
    expect(prep("Rescheduled the trip.")).toContain("change of plans");
    expect(prep("Did not go on the trip.")).toContain("change of plans");
    expect(planFollowUp("Printing","Completed the map","2026-12-19","2027-01-15")).toBeUndefined();
  });
  it("keeps the final day inside the following calendar month across a year boundary", () => {
    const prepare = (day:string) => prepareConversation(plan,[],day).message;
    expect(prepare("2026-12-31")).toContain("coming along");
    for (const day of ["2027-01-30","2027-01-31"]) expect(prepare(day)).toContain("How are things looking");
    expect(prepare("2027-02-01")).toContain("go ahead?");
  });
});

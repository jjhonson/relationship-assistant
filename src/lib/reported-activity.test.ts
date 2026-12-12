import {expect,it} from "vitest";
import {makeConnectionJourney,addConnectionEvent} from "./connection-journey";
import {reportedActivity} from "./reported-activity";

it("counts only dated user reports for the inclusive four-week window",()=>{
  let journey=makeConnectionJourney("fictional","Studio gathering");
  const today="2026-12-11";
  for (const [kind,day] of [["interaction_occurred","2026-10-10"],["sent","2026-11-14"],["prepared","2026-11-15"],
    ["meeting_scheduled",today],["reply_received",today],["interaction_occurred",today]] as const) {
    journey=addConnectionEvent(journey,{kind,happenedOn:day,summary:"Fictional event",outcome:""},today).journey;
  }
  expect(reportedActivity([journey],today).map(e=>e.kind)).toEqual(["interaction_occurred","prepared","sent"]);
  expect(reportedActivity([],today)).toEqual([]);
});

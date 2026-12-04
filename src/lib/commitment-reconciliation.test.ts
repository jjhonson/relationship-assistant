import {describe,expect,it} from "vitest";
import {commitmentCompletionCandidates,correctActionableMemory,createManualRelationshipRecord,mergeInteractionIntoRelationship,type InteractionExtraction,type RelationshipSource} from "./relationship-record";
import {selectHomeOpportunities} from "./home-view";
import {relationshipInteractionHistory} from "./relationship-overview";
import {inspectSavedEvidence} from "./attention-evidence";
const now=new Date("2026-12-03T20:00:00Z"),today="2026-12-03";
const prior:RelationshipSource={id:"pasted:promise",source:"manual",label:"Fictional meeting",observedAt:"2026-11-17"};
const later:RelationshipSource={id:"pasted:fulfillment",source:"manual",label:"Manually pasted sent email",observedAt:"2026-11-20"};
const empty:InteractionExtraction={summary:"Fictional exchange",relationshipContexts:[],relationshipRoles:[],tags:[],durableFacts:[],activeThreads:[],openLoops:[],stewardshipOpportunities:[],unknowns:[]};
const promise={commitment:"Share the research note",owner:"User",status:"Open" as const};
function seed(){
  const p=mergeInteractionIntoRelationship(createManualRelationshipRecord("Fictional Rowan"),{...empty,openLoops:[promise]},prior,now);
  p.contactCadenceDays=0;return p;
}
function completion(p:ReturnType<typeof seed>){return {...empty,completedCommitmentTokens:commitmentCompletionCandidates(p,later.observedAt).map(c=>c.token)};}
describe("positive commitment reconciliation",()=>{
  it("requires explicit completion and preserves separate source evidence and history",()=>{
    const p=seed(),open=mergeInteractionIntoRelationship(p,empty,later,now);
    expect(open.openLoops).toEqual(p.openLoops);
    const saved=mergeInteractionIntoRelationship(p,completion(p),later,now);
    expect(saved.openLoops).toEqual([]);
    expect(saved.actionableMemoryFeedback?.at(-1)).toMatchObject({disposition:"Done",sourceIds:[prior.id],originalText:promise.commitment,completionEvidence:{sourceId:later.id,observedAt:later.observedAt}});
    expect(selectHomeOpportunities([saved],"User",3,today)).toEqual([]);
    expect(relationshipInteractionHistory(saved,[],[],today)).toContainEqual(expect.objectContaining({label:"Commitment fulfillment recorded",date:later.observedAt,sourceId:later.id,countsAsContact:false}));
    expect(inspectSavedEvidence(saved,prior.id)?.details).toContainEqual({label:"Original commitment · Fulfillment inferred",value:promise.commitment});
    expect(inspectSavedEvidence(saved,later.id)?.details).toContainEqual({label:"Fulfillment evidence · Saved interpretation",value:promise.commitment});
    expect(p.openLoops).toHaveLength(1);
  });
  it("keeps confirmed, ambiguous, same-day, stale or newer promises and independent commitments",()=>{
    const p=seed(),proposed=completion(p);
    for(const source of [{...later,observedAt:prior.observedAt},{...later,speakerAttribution:"uncertain" as const},{...later,assumedMeetingYear:true as const},{...later,observedAt:"2026-12-04"},{...later,id:prior.id}]){
      expect(mergeInteractionIntoRelationship(p,proposed,source,now).openLoops).toEqual(p.openLoops);
    }
    const confirmed={...p,openLoops:[{...p.openLoops[0],userConfirmed:true as const}]};
    expect(mergeInteractionIntoRelationship(confirmed,proposed,later,now).openLoops).toEqual(confirmed.openLoops);
    const renewed=mergeInteractionIntoRelationship(p,{...empty,openLoops:[promise]},{...later,id:"renewed",observedAt:"2026-11-21"},now);
    expect(mergeInteractionIntoRelationship(renewed,proposed,later,now).openLoops).toEqual(renewed.openLoops);
    const other={commitment:"Arrange the next meeting",owner:"User",status:"Open" as const,sourceIds:[prior.id]};
    const extended={...p,openLoops:[...p.openLoops,other]};
    expect(mergeInteractionIntoRelationship(extended,proposed,later,now).openLoops).toEqual([other]);
    expect(mergeInteractionIntoRelationship(p,{...proposed,openLoops:[promise]},later,now).openLoops).toHaveLength(1);
  });
  it("rechecks person, status, source basis and ambiguous duplicates at save time", () => {
    const record = seed();
    const proposed = completion(record);
    const loop = record.openLoops[0];
    const changedRecords = [
      {...record, id: "other-fictional-person"},
      {...record, openLoops: [{...loop, status: "Overdue" as const}]},
      {...record, openLoops: [loop, {...loop}]},
      {...record, openLoops: [{...loop, sourceIds: ["missing"]}]},
      {...record, sources: [{...prior, assumedMeetingYear: true as const}]},
      {...record, sources: [{...prior, speakerAttribution: "uncertain" as const}]},
    ];
    for (const changed of changedRecords) {
      const saved = mergeInteractionIntoRelationship(changed, proposed, later, now);
      expect(saved.openLoops).toEqual(changed.openLoops);
      expect(saved.actionableMemoryFeedback).toEqual(changed.actionableMemoryFeedback);
    }
  });

  it("preserves explicit Done across a backfill, same-day rewording of the source, and stale extraction", () => {
    const record = seed();
    const proposed = {...completion(record), openLoops: [promise]};
    const decided = correctActionableMemory(record, {kind: "open-loop", ...promise}, "Done", {},
      new Date("2026-11-21T03:00:00Z")); // November 20 in the configured user zone.
    for (const source of [
      {...later, id: "backfill", observedAt: "2026-11-18"},
      later,
      {...later, id: "uncertain-year", observedAt: "2026-11-25", assumedMeetingYear: true as const},
    ]) {
      const saved = mergeInteractionIntoRelationship(decided, proposed, source, now);
      expect(saved.openLoops).toEqual([]);
      expect(saved.actionableMemoryFeedback).toEqual(decided.actionableMemoryFeedback);
    }
    const renewed = mergeInteractionIntoRelationship(decided, proposed, {...later, observedAt: "2026-11-21"}, now);
    expect(renewed.openLoops).toEqual([{...promise, sourceIds: [later.id]}]);
    expect(renewed.actionableMemoryFeedback).toEqual(decided.actionableMemoryFeedback);
  });
  it("blocks historical replay but allows a genuinely later new promise",()=>{
    const p=seed(),saved=mergeInteractionIntoRelationship(p,completion(p),later,now);
    const old=mergeInteractionIntoRelationship(saved,{...empty,openLoops:[promise]},{...prior,id:"old-replay"},now);
    expect(old.openLoops).toEqual([]);
    const fresh=mergeInteractionIntoRelationship(old,{...empty,openLoops:[promise]},{...prior,id:"new",observedAt:"2026-11-25"},now);
    expect(fresh.openLoops[0].sourceIds).toEqual(["new"]);
    expect(mergeInteractionIntoRelationship(fresh,{...empty,openLoops:[promise]},prior,now).openLoops).toEqual(fresh.openLoops);
  });
});

import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord, mergeInteractionIntoRelationship, type InteractionExtraction} from "./relationship-record";
import {buildConnectionCandidates} from "./connection-subjects";
import {selectHomeOpportunities} from "./home-view";
import {applyHomeOpportunityFeedback,homeOpportunityToken,homeDismissalReceipt,applyHomeDismissalFollowup} from "./home-opportunity-feedback";
import {homeAttentionReason,homeAttentionSources,inspectSavedEvidence,savedEvidenceHref} from "./attention-evidence";
import {relationshipInteractionHistory} from "./relationship-overview";
import {relationshipConnectionStats} from "./relationship-connection-stats";

const today="2026-12-03";
const now=new Date("2026-12-03T01:30:00.000Z"); // Dec 2 Mountain
const source={id:"pasted:fixture",source:"manual" as const,label:"Fictional meeting",observedAt:"2026-11-17"};
function seed(){
  const p=createManualRelationshipRecord("Fictional Rowan");
  p.sources.push(source);
  p.lastInteractionAt=source.observedAt;
  p.contactCadenceDays=0;
  p.openLoops=[{commitment:"Share the research note",owner:"User",status:"Open",sourceIds:[source.id]}];
  return p;
}
function respond(p:ReturnType<typeof seed>,decision:Parameters<typeof applyHomeOpportunityFeedback>[2]){
  const item=selectHomeOpportunities([p],"User",3,today)[0];
  return applyHomeOpportunityFeedback(p,homeOpportunityToken(p,item),decision,"User",today,now);
}
function extraction(p:ReturnType<typeof seed>):InteractionExtraction {
  const {commitment,owner,status}=p.openLoops[0];
  return {summary:"Fictional conversation",relationshipContexts:[],relationshipRoles:[],tags:[],durableFacts:[],activeThreads:[],
    openLoops:[{commitment,owner,status}],stewardshipOpportunities:[],unknowns:[]};
}
describe("exact Home attention responses",()=>{
  it("keeps neutral and salience feedback distinct without changing facts or on-demand ideas",()=>{
    for(const decision of ["dismiss","not-important"] as const){
      const p=seed(), saved=respond(p,decision);
      expect(saved.openLoops).toEqual(p.openLoops);
      expect(saved.sources).toEqual(p.sources);
      expect(saved.actionableMemoryFeedback).toEqual(p.actionableMemoryFeedback);
      expect(saved.dismissedConnectionSubjects?.[0]).toMatchObject({scope:"home",kind:"commitment",sourceIds:[source.id]});
      expect(saved.dismissedConnectionSubjects?.[0].reason).toBe(decision==="not-important"?"not-important":undefined);
      expect(selectHomeOpportunities([saved],"User",3,today)).toEqual([]);
      expect(buildConnectionCandidates(saved,"User").some(item=>item.kind==="commitment")).toBe(true);
    }
  });
  it("records Done as completion confirmed, not a new contact or actual action date",()=>{
    const p=seed(),saved=respond(p,"done");
    expect(saved.openLoops).toEqual([]);
    expect(saved.sources).toEqual(p.sources);
    expect(saved.lastInteractionAt).toBe(p.lastInteractionAt);
    const h=relationshipInteractionHistory(saved,[],[],today);
    expect(h[0]).toMatchObject({date:"2026-12-02",label:"Commitment confirmed complete",countsAsContact:false,sourceId:source.id});
    expect(h[0].detail).toContain("Actual completion date not recorded");
    expect(relationshipConnectionStats(saved,h,today).recordedDays).toBe(1);
    const replay=mergeInteractionIntoRelationship(saved,extraction(p),source,now);
    expect(replay.openLoops).toEqual([]);
  });
  it("retires an incorrect interpretation without blocking genuinely new evidence",()=>{
    const p=seed(),saved=respond(p,"incorrect");
    expect(saved.actionableMemoryFeedback?.[0]).toMatchObject({disposition:"Incorrect",observedBasisOnly:true,sourceIds:[source.id]});
    expect(saved.sources).toEqual(p.sources);
    expect(saved.openLoops).toEqual([]);
    expect(mergeInteractionIntoRelationship(saved,extraction(p),source,now).openLoops).toEqual([]);
    const newer={...source,id:"pasted:new",observedAt:"2026-12-01"};
    const revived=mergeInteractionIntoRelationship(saved,extraction(p),newer,now);
    expect(revived.openLoops).toHaveLength(1);
    expect(mergeInteractionIntoRelationship(revived,extraction(p),source,now).openLoops[0].sourceIds).toEqual([newer.id]);
  });
  it("rejects shifted candidates, changed evidence, duplicate identities and inappropriate cadence feedback",()=>{
    const p=seed(),item=selectHomeOpportunities([p],"User",3,today)[0],token=homeOpportunityToken(p,item);
    p.openLoops.unshift({commitment:"Send a different report",owner:"User",status:"Open",sourceIds:[source.id]});
    expect(()=>applyHomeOpportunityFeedback(p,token,"done","User",today,now)).toThrow(/changed/);
    const q=seed();
    const previousToken=homeOpportunityToken(q,selectHomeOpportunities([q],"User",3,today)[0]);
    q.sources.push({...source,id:"pasted:second",observedAt:"2026-11-18"});
    q.openLoops[0].sourceIds.push("pasted:second");
    expect(()=>applyHomeOpportunityFeedback(q,previousToken,"done","User",today,now)).toThrow(/changed/);
    const duplicate=seed();duplicate.openLoops.push({...duplicate.openLoops[0]});
    expect(()=>respond(duplicate,"done")).toThrow(/individual review/);
    const cadence=seed();cadence.openLoops=[];cadence.lastInteractionAt="2026-01-01";cadence.contactCadenceDays=30;
    expect(()=>respond(cadence,"done")).toThrow(/not a commitment/);
    expect(respond(cadence,"dismiss").dismissedCadenceCycle).toBe("cadence:2026-01-01:30");
  });
});
describe("inspectable saved attention evidence",()=>{
  it("explains recorded status, uses exact source routing and does not invent quotes",()=>{
    const p=seed(),item=selectHomeOpportunities([p],"User",3,today)[0];
    expect(homeAttentionReason(item)).toBe("Saved interpretation");
    expect(homeAttentionSources(item)).toEqual([{
      id:source.id,label:"Fictional meeting · Nov 17, 2026",href:savedEvidenceHref(p.id,source.id),
    }]);
    expect(savedEvidenceHref("a/b","pasted:one")).toBe("/relationships/a%2Fb?evidence=pasted%3Aone#saved-evidence");
    p.durableFacts.push({id:"changed",label:"Title",category:"Work",value:"New title",firstObservedAt:source.observedAt,
      lastObservedAt:"2026-11-30",sourceIds:[source.id,"later"]});
    const details = inspectSavedEvidence(p,source.id)?.details;
    expect(details).toEqual([{label:"Current recorded commitment · You · Open",value:"Share the research note"},
      {label:"Historical detail",value:expect.stringContaining("unavailable")}]);
    expect(details?.map(row=>row.value)).not.toContain("New title");
    expect(inspectSavedEvidence(p,"not-present")).toBeNull();
    expect(inspectSavedEvidence(respond(p,"done"),source.id)?.details).toContainEqual({label:"Reviewed memory · Done",value:"Share the research note"});
  });
});

describe("compact attention explanations",()=>{
  it("does not repeat a punctuated commitment or pretend to know whether it was fulfilled",()=>{
    const p=seed();
    p.openLoops[0].commitment="Share the research note.";
    const item=selectHomeOpportunities([p],"User",3,today)[0];
    expect(item.topic).toBe("Share the research note.");
    expect(homeAttentionReason(item)).toBe("Saved interpretation");
    expect(homeAttentionSources(item)[0].label).toBe("Fictional meeting · Nov 17, 2026");
    p.openLoops[0].status="Overdue";
    expect(homeAttentionReason(selectHomeOpportunities([p],"User",3,today)[0])).toBe("Saved as overdue");
  });
  it("retains each dated commitment source and its exact destination",()=>{
    const p=seed(),second={...source,id:"pasted:second",observedAt:"2026-11-18",label:"Fictional sent email"};
    p.sources.push(second);
    p.openLoops[0].sourceIds.push(second.id);
    const item=selectHomeOpportunities([p],"User",3,today)[0];
    expect(homeAttentionSources(item)).toEqual([
      {id:source.id,label:"Fictional meeting · Nov 17, 2026",href:savedEvidenceHref(p.id,source.id)},
      {id:second.id,label:"Fictional sent email · Nov 18, 2026",href:savedEvidenceHref(p.id,second.id)},
    ]);
  });
  it("shows the last recorded contact date once and distinguishes selected cadence",()=>{
    const p=seed();
    p.openLoops=[];p.contactCadenceDays=30;
    p.lastInteractionAt="2026-10-01";
    p.sources=[{...source,observedAt:"2026-10-01"}];
    const item=selectHomeOpportunities([p],"User",3,today)[0];
    expect(item.kind).toBe("cadence");
    expect(homeAttentionReason(item)).toBe("Last recorded contact: Oct 1, 2026. Your preferred cadence: about monthly.");
    expect(homeAttentionSources(item)).toEqual([{id:source.id,label:"Fictional meeting",href:savedEvidenceHref(p.id,source.id)}]);
    delete p.contactCadenceDays;
    p.intention={mode:"Stay Close"} as typeof p.intention;
    const suggested=selectHomeOpportunities([p],"User",3,today)[0];
    expect(homeAttentionReason(suggested)).toContain("Suggested cadence: about monthly.");
    p.sources=[];
    const withoutSource=selectHomeOpportunities([p],"User",3,today)[0];
    expect(homeAttentionReason(withoutSource)).toContain("Oct 1, 2026");
    expect(homeAttentionSources(withoutSource)).toEqual([]);
  });
});

describe("optional feedback after one-click dismissal",()=>{
  function dismissedFixture(p=seed()){
    const token=homeOpportunityToken(p,selectHomeOpportunities([p],"User",1,today)[0]);
    const saved=applyHomeOpportunityFeedback(p,token,"dismiss","User",today,now);
    return {p,saved,receipt:homeDismissalReceipt(p,saved,token,"User",today)};
  }
  const later=new Date("2026-12-03T02:00:00Z");
  it("undoes only the neutral dismissal, preserving commitments and sources",()=>{
    const {p,saved,receipt}=dismissedFixture();
    const restored=applyHomeDismissalFollowup(saved,receipt,"undo","User",today,later);
    expect(restored.openLoops).toEqual(p.openLoops);
    expect(restored.sources).toEqual(p.sources);
    expect(restored.lastInteractionAt).toBe(p.lastInteractionAt);
    expect(restored.dismissedConnectionSubjects).toEqual(p.dismissedConnectionSubjects ?? []);
    expect(selectHomeOpportunities([restored],"User",1,today)).toHaveLength(1);
    expect(()=>applyHomeDismissalFollowup(restored,receipt,"undo","User",today,later)).toThrow(/changed/);
  });
  it("upgrades the same neutral dismissal to salience or specific accuracy feedback",()=>{
    const {p,saved,receipt}=dismissedFixture();
    const low=applyHomeDismissalFollowup(saved,receipt,"not-important","User",today,later);
    expect(low.openLoops).toEqual(p.openLoops);
    expect(low.dismissedConnectionSubjects).toHaveLength(1);
    expect(low.dismissedConnectionSubjects?.[0].reason).toBe("not-important");
    expect(low.actionableMemoryFeedback).toEqual(p.actionableMemoryFeedback);
    const inaccurate=applyHomeDismissalFollowup(saved,receipt,"incorrect","User",today,later);
    expect(inaccurate.openLoops).toEqual([]);
    expect(inaccurate.sources).toEqual(p.sources);
    expect(inaccurate.actionableMemoryFeedback?.[0]).toMatchObject({disposition:"Incorrect",observedBasisOnly:true,sourceIds:[source.id]});
    expect(()=>applyHomeDismissalFollowup(inaccurate,receipt,"incorrect","User",today,later)).toThrow(/changed/);
  });
  it("rejects changed records, wrong receipts and replay while allowing JSON key reordering",()=>{
    const {saved,receipt}=dismissedFixture();
    const changed={...saved,openLoops:[{...saved.openLoops[0],commitment:"Different promise"}]};
    expect(()=>applyHomeDismissalFollowup(changed,receipt,"incorrect","User",today,later)).toThrow(/changed/);
    expect(()=>applyHomeDismissalFollowup(saved,{...receipt,token:"0".repeat(64)},"undo","User",today,later)).toThrow(/changed/);
    const reordered=Object.fromEntries(Object.entries(saved).reverse()) as typeof saved;
    expect(applyHomeDismissalFollowup(reordered,receipt,"undo","User",today,later).openLoops).toEqual(saved.openLoops);
  });
  it("allows undo but no commitment feedback for a cadence suggestion",()=>{
    const p=seed();p.openLoops=[];p.lastInteractionAt="2026-01-01";p.contactCadenceDays=30;
    const {saved,receipt}=dismissedFixture(p);
    expect(receipt.kind).toBe("cadence");
    expect(()=>applyHomeDismissalFollowup(saved,receipt,"incorrect","User",today,later)).toThrow(/changed/);
    const restored=applyHomeDismissalFollowup(saved,receipt,"undo","User",today,later);
    expect(restored.dismissedCadenceCycle).toBeUndefined();
    expect(selectHomeOpportunities([restored],"User",1,today)[0]?.kind).toBe("cadence");
  });
});

import {randomUUID} from "node:crypto";
import {expect,it} from "vitest";
import {createManualRelationshipRecord, mergeInteractionIntoRelationship, type InteractionExtraction, type RelationshipRecord, type RelationshipSource} from "../relationship-record";
import {applyPersonImportMemory} from "../gmail/person-import-memory";
import {makeConnectionJourney, addConnectionEvent} from "../connection-journey";
import {retainGranolaObservations} from "./observations";
import {planGranolaRemoval} from "./removal";
import {validateRecordCollections} from "../../../scripts/store-collections.mjs";

const day="2026-11-20", earlier="2026-11-10", later="2026-11-25";
function blank():InteractionExtraction {return {summary:"",relationshipContexts:[],relationshipRoles:[],tags:[],unknowns:[],activeThreads:[],durableFacts:[],openLoops:[],stewardshipOpportunities:[]};}
function meeting(person:RelationshipRecord, when=day):RelationshipSource {
  return {id:"granola:"+randomUUID(),source:"transcript",observedAt:when,label:"Granola conversation",
    ownerObservations:[{kind:"Idea",value:"test a pottery glaze"}],granola:{scope:"a".repeat(64),noteId:"not_"+randomUUID().replaceAll("-","").slice(0,14),
      version:day+"T12:00:00.000Z",digest:"b".repeat(64),relationshipId:person.id,range:null,speakerReview:"confirmed-pair",
      importedAt:day+"T13:00:00.000Z",spans:[],url:null,observations:{metadata:"f".repeat(64),threads:[],promises:[]}}};
}
const doc=(p:RelationshipRecord)=>({relationships:[p],captures:[],connectionJourneys:[]});
const fact=(value:string,existingFactId="")=>({category:"Interest" as const,label:"Pottery",value,existingFactId});
const thread=(state:string,existingThreadId="")=>({topic:"Studio",state,whyItMatters:"",nextChangeSignal:"",existingThreadId});
const started=()=>createManualRelationshipRecord("Fictional Rowan","Former colleague");
function ordinary(p:RelationshipRecord,when:string,ex:Partial<InteractionExtraction>) {
  return mergeInteractionIntoRelationship(p,{...blank(),...ex},{id:"pasted:"+randomUUID(),source:"manual",label:"Your conversation",observedAt:when});
}
it("separates same-label values, earlier contextual links, exact values and dated thread history",()=>{
  const base=ordinary(started(),earlier,{durableFacts:[fact("clay"),fact("ink")],activeThreads:[thread("Considering a lease")]});
  base.durableFacts[0].sourceIds.push(base.sources[0].id);
  const source=meeting(base);
  const saved=retainGranolaObservations(base,source,{...blank(),tags:["private tag"],unknowns:["private question"],relationshipContexts:["Family"],
    durableFacts:[fact("glaze",base.durableFacts[0].id),fact("ink")],activeThreads:[thread("Closed",base.activeThreads[0].id)],
    openLoops:[{owner:"User",status:"Open",commitment:"send the catalog"}]});
  expect(saved.activeThreads).toEqual(base.activeThreads);
  expect(saved.sources.at(-1)?.granola?.observations).toMatchObject({threads:[{topic:"Studio",state:"Closed"}],promises:[{owner:"User",commitment:"send the catalog"}]});
  expect(saved.tags).toEqual(base.tags);expect(saved.unknowns).toEqual(base.unknowns);
  expect(saved.openLoops).toEqual(base.openLoops);expect(saved.inferredRelationshipContexts).toEqual(base.inferredRelationshipContexts);
  const {result,review}=planGranolaRemoval(doc(saved),saved.id,source.id);
  expect(review.kept).toEqual(["Pottery · ink"]);
  expect(result.relationships[0].durableFacts).toEqual(base.durableFacts);
  expect(result.relationships[0].lastInteractionAt).toBe(earlier);
  expect(JSON.stringify(result)).not.toMatch(/test a pottery glaze|send the catalog|Closed|private tag|private question/);
});
it("preserves later manual and Gmail assertions and a separate Granola meeting when one is removed",()=>{
  const p=started(),first=meeting(p),second=meeting(p,earlier);
  let saved=retainGranolaObservations(p,first,{...blank(),durableFacts:[fact("glaze")]});
  saved=retainGranolaObservations(saved,second,{...blank(),durableFacts:[fact("glaze")]});
  const updated=ordinary(saved,later,{durableFacts:[fact("wheel",saved.durableFacts[0].id)],activeThreads:[thread("Taking classes")]});
  const address="rowan@example.test",mailboxAddress="owner@example.test";
  const mail=applyPersonImportMemory([updated],[],[],{scope:{personId:p.id,mailboxAddress,confirmedAddresses:[address]},
    candidate:{providerKey:"gmail:"+mailboxAddress+":m1",messageId:"m1",threadId:"t1",observedAt:"2026-11-26T17:00:00.000Z",direction:"received",contactAddress:address},
    extraction:{durableFacts:[{...fact("glaze"),label:"Craft"}]}},new Date("2026-11-28T17:00:00Z"));
  if (mail.kind!=="saved") throw Error(mail.kind);
  const next=planGranolaRemoval(doc(mail.record),p.id,first.id).result.relationships[0];
  expect(next.lastInteractionAt).toBe("2026-11-26");expect(next.activeThreads[0].state).toBe("Taking classes");
  expect(next.durableFacts.filter(f=>f.value==="glaze").map(f=>f.sourceIds[0]).sort()).toEqual([second.id,mail.record.sources.at(-1)!.id].sort());
  expect(next.durableFacts.find(f=>f.value==="wheel")!.sourceIds).not.toContain(first.id);
  expect(planGranolaRemoval(doc(next),p.id,second.id).result.relationships[0].durableFacts.some(f=>f.value==="glaze")).toBe(true);
});
it("preserves a same-day actual event, detaches its generated subject and declines unknown or cross-person dependencies",()=>{
  const p=started(),source=meeting(p),person=retainGranolaObservations(p,source,blank());
  const journey=makeConnectionJourney(p.id,"Private suggestion",{basisSourceIds:[source.id],basisId:source.id});
  const {journey:reported}=addConnectionEvent(journey,{kind:"interaction_occurred",happenedOn:day,summary:"We met that afternoon",outcome:""},later);
  const d={...doc(person),connectionJourneys:[reported]};
  const before=structuredClone(d);
  const removed=planGranolaRemoval(d,p.id,source.id).result;
  expect(removed.relationships[0].lastInteractionAt).toBe(day);
  expect(removed.connectionJourneys[0]).toMatchObject({subject:"Connection journal",basisSourceIds:[],basisId:"",events:reported.events});
  expect(d).toEqual(before);
  const other=started();other.history.evidenceIds=[source.id];
  expect(()=>planGranolaRemoval({...d,relationships:[person,other]},p.id,source.id)).toThrow(/depends/);
  expect(()=>validateRecordCollections({...d,relationships:[person,other]})).toThrow(/cross-person/);
  expect(()=>planGranolaRemoval({...d,future:{sourceRef:source.id}} as typeof d,p.id,source.id)).toThrow(/depends/);
  expect(d).toEqual(before);
});
it("accepts legacy v1 for reading, rejects unsafe rollback and rejects malformed current locators",()=>{
  const p=started(),source=meeting(p),saved=retainGranolaObservations(p,source,{...blank(),durableFacts:[fact("clay")]});
  validateRecordCollections(doc(saved));
  const corrupted=structuredClone(saved);corrupted.durableFacts[0].sourceIds.push("older");
  expect(()=>validateRecordCollections(doc(corrupted))).toThrow(/fact reference/);
  const legacy:RelationshipRecord=structuredClone(saved);delete legacy.sources.at(-1)!.granola!.observations;
  delete legacy.gmailBaselineContactDay;
  validateRecordCollections(doc(legacy));
  expect(()=>planGranolaRemoval(doc(legacy),p.id,source.id)).toThrow(/older receipt/);
  const bad=structuredClone(saved);bad.sources.at(-1)!.granola!.observations!.threads=[{topic:"",state:"private"}];
  expect(()=>validateRecordCollections(doc(bad))).toThrow(/observations/);
});

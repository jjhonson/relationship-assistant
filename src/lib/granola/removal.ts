import {relationshipMemoryVersion} from "../gmail/person-import-removal";
import {randomUUID} from "node:crypto";
import {isCaptureForRelationship, type CaptureEvent} from "../capture";
import type {ConnectionJourney} from "../connection-journey";
import type {RelationshipRecord, RelationshipSource} from "../relationship-record";
import type {RoleAcceptance} from "../role-acceptance";
import {digest} from "./meeting";
import {GranolaError, validDay} from "./reader";

type Document = {relationships:RelationshipRecord[]; captures:CaptureEvent[]; connectionJourneys:ConnectionJourney[]; roleAcceptances?:RoleAcceptance[]};
function unresolved():never { throw new GranolaError("Another saved item depends on this meeting in a way that cannot be separated safely. Nothing was removed."); }
function references(value:unknown, id:string):boolean {
  if (typeof value === "string") return value.includes(id);
  return !!value && typeof value === "object" && Object.entries(value).some(([k,v])=>k.includes(id) || references(v,id));
}
function currentDay(person:RelationshipRecord, remaining:RelationshipSource[], doc:Document) {
  const candidates = [person.gmailBaselineContactDay,person.history.latestObservedMeaningfulInteraction,
    ...remaining.filter(s=>s.gmailImport || s.source==="transcript" || s.id.startsWith("pasted:")).map(s=>s.observedAt),
    ...doc.captures.filter(c=>isCaptureForRelationship(c,person.id)).map(c=>c.reportedInteractionAt),
    ...doc.connectionJourneys.filter(j=>j.relationshipId===person.id).flatMap(j=>j.events.filter(e=>
      ["sent","reply_received","interaction_occurred"].includes(e.kind)).map(e=>e.happenedOn))];
  return candidates.filter(validDay).sort().at(-1) ?? null;
}
export function planGranolaRemoval(doc:Document, personId:string, sourceId:string, now=new Date()) {
  const record = doc.relationships.find(p=>p.id===personId);
  const source = record?.sources.find(s=>s.id===sourceId);
  if (!record || !source?.granola) throw new GranolaError("This saved meeting is absent. Reopen the person's history to check.");
  const receipt=source.granola, observations=receipt.observations;
  if (!observations || record.gmailBaselineContactDay===undefined)
    throw new GranolaError("This older receipt has no reversible observation history. Automatic removal is unavailable.");
  if (Object.keys(source).some(k=>!["id","source","label","observedAt","ownerObservations","granola","roleUpdateBasis","roleUpdateDismissed"].includes(k))) unresolved();
  const linked = record.durableFacts.filter(f=>f.sourceIds.includes(sourceId));
  if (linked.some(f=>f.sourceIds.length!==1 || !f.id.startsWith(sourceId+":fact:") ||
      Object.keys(f).some(k=>!["id","label","category","value","sourceIds","firstObservedAt","lastObservedAt"].includes(k)))) unresolved();
  const remaining = record.durableFacts.filter(f=>!f.sourceIds.includes(sourceId));
  const corrections=(source.ownerObservations ?? []).filter(o=>o.correctedAt);
  const sources=record.sources.filter(s=>s.id!==sourceId).map(s=>{
    if (s.roleUpdateBasis!==sourceId) return s;
    const next={...s}; delete next.roleUpdateBasis; return next;
  });
  if (corrections.length) sources.push({id:"manual-correction:"+randomUUID(),source:"manual",
    observedAt:source.observedAt,label:"Your corrected meeting observation",ownerObservations:corrections});
  const next={...record,sources,durableFacts:remaining,updatedAt:now.toISOString()};
  const uncertain:string[]=[];
  if (record.actionableMemoryFeedback) next.actionableMemoryFeedback=record.actionableMemoryFeedback.map(f=>{
    if (f.completionEvidence?.sourceId!==sourceId) return f;
    if (f.disposition!=="Done" || f.kind!=="open-loop" || !f.sourceIds.length ||
        !f.sourceIds.every(id=>sources.some(s=>s.id===id)) || f.replacement) unresolved();
    uncertain.push(f.originalText);
    const feedback={...f,disposition:"Outcome unknown after source removal" as const,decidedAt:now.toISOString()};
    delete feedback.completionEvidence;
    return feedback;
  });
  if (record.dismissedConnectionSubjects) next.dismissedConnectionSubjects=record.dismissedConnectionSubjects.filter(item=>{
    if (!item.sourceIds.includes(sourceId)) return true;
    if (item.sourceIds.length!==1) unresolved();
    return false;
  });
  const journals=doc.connectionJourneys.map(j=>{
    if (!j.basisSourceIds.includes(sourceId)) return j;
    if (j.relationshipId!==personId || j.basisSourceIds.length!==1) unresolved();
    // A generated topic can contain source wording. User-reported events stand on their own.
    return {...j,basisSourceIds:[],basisId:"",subject:"Connection journal"};
  });
  const roleAcceptances=doc.roleAcceptances?.map(event=>({...event,matches:event.matches.filter(m=>{
    if (m.sourceId!==sourceId) return true;
    if (m.personId!==personId) unresolved();
    return false;
  })}));
  if (record.lastInteractionAt===source.observedAt) next.lastInteractionAt=currentDay(record,sources,doc);
  if (next.lastInteractionAt!==record.lastInteractionAt && next.dismissedCadenceCycle?.startsWith("cadence:"+source.observedAt+":")) delete next.dismissedCadenceCycle;
  if (!sources.some(s=>s.gmailImport || s.granola?.observations)) delete next.gmailBaselineContactDay;
  const result={...doc,relationships:doc.relationships.map(p=>p===record?next:p),connectionJourneys:journals,
    ...(roleAcceptances ? {roleAcceptances} : {})};
  // Include old extensions and other people's records. Never guess the meaning of an unknown reference.
  if (references(result,sourceId)) unresolved();
  const independent=linked.filter(f=>remaining.some(o=>o.category===f.category && o.label===f.label && o.value===f.value));
  const removed=[...linked.map(f=>f.label+" · "+f.value),...observations.threads.map(t=>t.topic+" · "+t.state),
    ...observations.promises.map(p=>p.owner+" · "+p.commitment),...(source.ownerObservations??[]).filter(o=>!o.correctedAt).map(o=>"Your "+o.kind.toLowerCase()+" · "+o.value)];
  const kept=[...independent.map(f=>f.label+" · "+f.value),...corrections.map(o=>"Your correction · "+o.value)];
  const affectedJournals=journals.filter((j,i)=>j!==doc.connectionJourneys[i]).length;
  const review={person:record.personLabel,day:source.observedAt,removed,kept,uncertain,contactDay:next.lastInteractionAt,affectedJournals};
  // Bind all material effects, including journal edits. The hash never contains provider credentials or transcript text.
  const version=digest([personId,sourceId,receipt.version,receipt.digest,relationshipMemoryVersion(record),review,
    doc.connectionJourneys.filter(j=>j.basisSourceIds.includes(sourceId)),doc.roleAcceptances?.filter(e=>e.matches.some(m=>m.sourceId===sourceId))]);
  return {result,version,scope:receipt.scope,review};
}

import { createHash } from "node:crypto";
import type { RelationshipRecord } from "./relationship-record";
import type { HomeCaptureChoices } from "./home-direct-capture";

export function pastedSubmissionDigest(input: {transcript:string;interactionDate:string;sourceLabel:string;newPersonLabel?:string;ownerSpeaker?:string}) {
  return createHash("sha256").update(JSON.stringify({
    interactionDate:input.interactionDate,sourceLabel:input.sourceLabel,transcript:input.transcript.trim(),
    ...(input.ownerSpeaker ? {ownerSpeaker:input.ownerSpeaker} : {}),
    ...(input.newPersonLabel === undefined ? {} : {newPersonLabel:input.newPersonLabel}),
  })).digest("hex");
}

export function priorPastedReceipt(people:readonly RelationshipRecord[], input: {
  text:string;submissionId:string;choices?:HomeCaptureChoices;contextRelationshipId?:string;
}):{kind:"none"}|{kind:"conflict"}|{kind:"saved";relationshipId:string;sourceId:string} {
  const matches=people.flatMap(person=>(person.sources??[]).filter(source=>source.id==="pasted:"+input.submissionId).map(source=>({person,source})));
  if(!matches.length)return {kind:"none"};
  if(matches.length!==1)return {kind:"conflict"};
  const {person,source}=matches[0];
  const choices=input.choices;
  if((input.contextRelationshipId&&input.contextRelationshipId!==person.id)||
     (choices?.kind&&choices.kind!=="conversation")||
     (choices?.relationshipId&&choices.relationshipId!=="__new__"&&choices.relationshipId!==person.id)||
     (choices?.relationshipId==="__new__"&&(person.id!==input.submissionId||
       (!!choices.newPersonLabel&&choices.newPersonLabel.trim()!==person.personLabel)))||
     (choices?.interactionDate&&choices.interactionDate!==source.observedAt)||
     !source.submissionDigest)return {kind:"conflict"};
  const fields={ownerSpeaker:choices?.ownerSpeaker,transcript:input.text,interactionDate:source.observedAt,sourceLabel:source.label};
  const existing=pastedSubmissionDigest(fields);
  const created=person.id===input.submissionId?pastedSubmissionDigest({...fields,newPersonLabel:person.personLabel}):null;
  if(source.submissionDigest!==existing&&source.submissionDigest!==created)return {kind:"conflict"};
  return {kind:"saved",relationshipId:person.id,sourceId:source.id};
}


export function sameDayConversationSources(record: RelationshipRecord, day: string) {
  return record.sources.filter(source => source.observedAt === day && (
    source.id.startsWith("pasted:") || source.granola || source.gmailImport || source.source === "transcript"
  ));
}

export function overlapVersion(sources: readonly {id:string}[]) {
  return JSON.stringify(sources.map(source => source.id).sort());
}

/** Exact same scoped report, including date, source and original text.
 * Not semantic deduplication, and never treats a share link as proof.
 * Legacy new-person captures bind the originally supplied person label.
 */
export function exactPreviouslyPastedConversation(record:RelationshipRecord,input:{
  transcript:string;interactionDate:string;sourceLabel:string;ownerSpeaker?:string;
}) {
  const digest=pastedSubmissionDigest(input);
  const created=pastedSubmissionDigest({...input,newPersonLabel:record.personLabel});
  return record.sources.find(source=>source.source==="manual"&&source.id.startsWith("pasted:")&&
    source.observedAt===input.interactionDate&&source.label===input.sourceLabel&&
    (source.submissionDigest===digest||
      (source.id==="pasted:"+record.id&&source.submissionDigest===created)));
}


/** The page verifies this exact source is saved to the selected record. */
export function pastedCaptureDestination(personId:string,sourceId?:string) {
  return "/relationships/"+encodeURIComponent(personId)+(sourceId?"?meetingSaved="+encodeURIComponent(sourceId):"?updated=1");
}

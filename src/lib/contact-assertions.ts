import type { RelationshipRecord, RelationshipSource, ContactFieldAssertion } from "./relationship-record";
import { normalizedContactValue, professionalRole } from "./contact-normalization";
import { captureLocalDay } from "./capture-calendar";

export type AssertableContactField=ContactFieldAssertion["field"];
type Assertion = Pick<ContactFieldAssertion,"field"|"value">;
export type ContactAssertionInput={kind:"none"}|{kind:"invalid"}|({kind:"assertion"}&Assertion);
const requestPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields="(?:current title|job title|title|current company|company|employer|home location|home city|residence)";
const subject="(?:(?:his|her|their|the)\\s+)?";
const prefix="(?:(?:actually|correction)[:,]?\\s+)?";
const direct=new RegExp("^"+prefix+subject+"("+fields+")\\s*(?::\\s*|\\s+(?:is|should be)\\s+)(.*)$","i");
const imperative=new RegExp("^"+prefix+"(?:please\\s+)?(?:correct|set|update)\\s+"+subject+"("+fields+")\\s+to\\s+(.*)$","i");

/** Narrow owner-authored field assignments only. Do not classify quotes,
 * questions, multi-line material, retirement, hypotheses or mixed edits as
 * authority. A simple assignment is confirmation of the value, not evidence
 * of when a move or employment change occurred. */
export function parseContactAssertion(text:string):ContactAssertionInput {
  const line=text.trim();
  if(!line||line.length>250||/[\r\n]/.test(line)||/\?\s*$/.test(line))return {kind:"none"};
  const match=imperative.exec(line)??direct.exec(line);
  if(!match)return {kind:"none"};
  const field:AssertableContactField=/title/i.test(match[1])?"Title":/company|employer/i.test(match[1])?"Company":"Location";
  const value=match[2].trim();
  if(!value||value.length>120||value.split(/\s+/).length>14||
      !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} &+.,()'’/-]*$/u.test(value)||
      /[.]\s+(?:I|he|she|they|we|the|his|her|their|please|also|and)\b/i.test(value)||
      /\b(?:maybe|perhaps|probably|might|could|possibly|not sure|i think|i guess|i believe|unknown|not recorded|not provided|n\/a|none|unclear|former|previously|retired|used to|no longer|instead of|rather than|not|or|until|as of|will be|planning to)\b/i.test(value)||
      /\b(?:he|she|they|i|we|you|his|her|their)\s+(?:is|are|was|were|has|have|had|works?|lives?|said|says|told|moved|will|should|may|might|also|want|need|think|know)\b/i.test(value)||
      /\b(?:and|also)\s+(?:(?:the|his|her|their)\s+)?(?:title|company|employer|home city|home location|residence|email|phone)\b/i.test(value)||
      /\b(?:https?|www)\b|@/.test(value)||
      (field==="Title"&&(/\bat\b|\bfull[- ]time\b|\bpart[- ]time\b|\b\d{4}\b/i.test(value)||professionalRole(value)?.status==="former")))return {kind:"invalid"};
  return {kind:"assertion",field,value};
}
export function contactAssertionSourceId(requestId:string){return "contact-assertion:"+requestId;}
export function contactAssertionDestination(personId:string,requestId:string){
  return "/relationships/"+encodeURIComponent(personId)+"?contactUpdated="+encodeURIComponent(requestId);
}
export function hasContactAssertionRequest(records:readonly RelationshipRecord[],id:string){
  return records.some(person=>person.sources.some(source=>source.id===contactAssertionSourceId(id)));
}
export function isContactAssertionSource(source:RelationshipSource):boolean{
  const assertion=source.contactAssertion;
  return source.source==="manual"&&source.id.startsWith("contact-assertion:")&&
    requestPattern.test(source.id.slice("contact-assertion:".length))&&
    !!assertion&&["Title","Company","Location"].includes(assertion.field)&&
    typeof assertion.value==="string"&&assertion.value.trim().length>0&&assertion.value.length<=120&&
    Number.isFinite(Date.parse(assertion.confirmedAt));
}
export function latestContactAssertions(record:RelationshipRecord,today:string){
  const result=new Map<AssertableContactField,RelationshipSource & {contactAssertion:ContactFieldAssertion}>();
  // Sources are appended in atomic write order. Use the confirmation instant
  // (not the encounter or provider import date), with write order for ties.
  for(const source of record.sources){
    if(!isContactAssertionSource(source)||!source.contactAssertion||
        !/^\d{4}-\d{2}-\d{2}$/.test(source.observedAt)||source.observedAt>today)continue;
    const prior=result.get(source.contactAssertion.field);
    if(!prior||Date.parse(prior.contactAssertion.confirmedAt)<=Date.parse(source.contactAssertion.confirmedAt)){
      result.set(source.contactAssertion.field,{...source,contactAssertion:source.contactAssertion});
    }
  }
  return result;
}
export function priorContactAssertionReceipt(records:readonly RelationshipRecord[],input:{
  text:string;submissionId:string;contextRelationshipId?:string;importedTextFile?:boolean;
}):{kind:"none"}|{kind:"conflict"}|{kind:"saved";relationshipId:string}{
  const hits=records.flatMap(person=>person.sources.filter(s=>s.id===contactAssertionSourceId(input.submissionId)).map(source=>({person,source})));
  if(!hits.length)return {kind:"none"};
  if(hits.length!==1||input.importedTextFile)return {kind:"conflict"};
  const {person,source}=hits[0],parsed=parseContactAssertion(input.text);
  const saved=source.contactAssertion;
  if(person.id!==input.contextRelationshipId||!isContactAssertionSource(source)||!saved||
      parsed.kind!=="assertion"||saved.field!==parsed.field||saved.value!==parsed.value)return {kind:"conflict"};
  return {kind:"saved",relationshipId:person.id};
}

/** Append independent explicit evidence. Never mutate a fact, an encounter,
 * or any historical observation. No model call and no raw pasted material. */
export function applyContactAssertion(record:RelationshipRecord,text:string,requestId:string,now=new Date(),timeZone=process.env.RELATIONSHIP_USER_TIME_ZONE??"America/Denver"){
  if(!requestPattern.test(requestId))throw new Error("Invalid correction request.");
  const parsed=parseContactAssertion(text);
  if(parsed.kind!=="assertion")throw new Error("An explicit single-field confirmation is required.");
  const prior=priorContactAssertionReceipt([record],{text,submissionId:requestId,contextRelationshipId:record.id});
  if(prior.kind==="saved")return {record,duplicate:true as const};
  if(prior.kind==="conflict")throw new Error("This confirmation request belongs to different material.");
  const source:RelationshipSource={
    id:contactAssertionSourceId(requestId),source:"manual",label:"Contact detail confirmed by you",
    observedAt:captureLocalDay(now.toISOString(),timeZone),
    contactAssertion:{field:parsed.field,value:parsed.value,confirmedAt:now.toISOString()},
  };
  return {record:{...record,updatedAt:now.toISOString(),sources:[...record.sources,source]},duplicate:false as const};
}
export function confirmedContactMemory(record:RelationshipRecord,today:string){
  return [...latestContactAssertions(record,today).values()].map(source=>({
    field:source.contactAssertion.field,
    value:normalizedContactValue(source.contactAssertion.field,source.contactAssertion.value).value,
    confirmedOn:source.observedAt,
  }));
}

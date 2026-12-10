import type { RelationshipRecord, RelationshipSource, ContactFieldAssertion } from "./relationship-record";
import { normalizedContactValue, professionalRole } from "./contact-normalization";
import { captureLocalDay } from "./capture-calendar";

export type AssertableContactField=ContactFieldAssertion["field"];
export type ContactAssertion = Pick<ContactFieldAssertion,"field"|"value">;
type Assertion = ContactAssertion;
export type ContactAssertionInput={kind:"none"}|{kind:"invalid"}|({kind:"assertion"}&Assertion);
const requestPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const fields="(?:current title|job title|title|current company|company name|company|employer|home location|home city|residence|(?:work |personal )?email(?: address)?|linkedin(?: (?:profile(?: url)?|page(?: url)?|url))?)";
const subject="(?:(?:his|her|their|the)\\s+)?";
const prefix="(?:(?:actually|correction)[:,]?\\s+)?";
const direct=new RegExp("^"+prefix+subject+"("+fields+")\\s*(?::\\s*|\\s+(?:is|should be)\\s+)(.*)$","i");
const imperative=new RegExp("^"+prefix+"(?:please\\s+)?(?:correct|set|update)\\s+"+subject+"("+fields+")\\s+to\\s+(.*)$","i");

function safeProfileUrl(value:string):boolean{
  if(value.length>350||/[\s\x00-\x1f\x7f]/.test(value))return false;
  try{
    const url=new URL(value);
    return url.protocol==="https:"&&["linkedin.com","www.linkedin.com"].includes(url.hostname)&&
      !url.username&&!url.password&&!url.port&&!url.search&&!url.hash&&/^\/in\/[A-Za-z0-9_%.-]+\/?$/.test(url.pathname);
  }catch{return false;}
}
/** A single ordinary mailbox address, never a mailto URL, display name,
 * list, or quoted/ambiguous value. Syntax is not mailbox ownership proof. */
export function safeContactEmail(value:string):boolean {
  if(value.length>254||/[\s\x00-\x1f\x7f]/.test(value))return false;
  const parts=value.split("@");
  if(parts.length!==2)return false;
  const [local,domain]=parts;
  if(!local||local.length>64||!/^[A-Z0-9._%+-]+$/i.test(local)||
     local.startsWith(".")||local.endsWith(".")||local.includes(".."))return false;
  const labels=domain.split(".");
  return labels.length>=2&&/^[A-Z]{2,63}$/i.test(labels.at(-1)!)&&
    labels.every(label=>label.length<=63&&/^[A-Z0-9](?:[A-Z0-9-]*[A-Z0-9])?$/i.test(label));
}

export class ContactAssertionChangedError extends Error {}

export class ContactAssertionEmailConflictError extends Error {
  constructor(){super("This email address is already associated with another saved person.");this.name="ContactAssertionEmailConflictError";}
}

function unquote(value:string){
  const text=value.trim();
  const pair=/^"([^"\r\n]+)"\.?$/.exec(text)??/^“([^“”\r\n]+)”\.?$/.exec(text);
  return pair?pair[1].trim():text;
}
/** A direct statement about a recognized field of the selected person.
 * No model-derived write authority, no implied retirement of old values. */
export function parseContactAssertion(text:string,personLabel=""):ContactAssertionInput {
  let line=text.trim();
  if(!line||line.length>600||/[\r\n]/.test(line)||/\?\s*$/.test(line))return {kind:"none"};
  // "The name of Rowan's company is ..." is equivalent to "His company is ...".
  // Match the subject against the selected record, not arbitrary mentions.
  const named=/^(?:(?:actually|correction)[:,]?\s+)?(?:the name of\s+)?([\p{L}][\p{L}\p{M} .'-]{0,119})['’]s\s+(.+)$/iu.exec(line);
  if(named&&direct.test("their "+named[2])){
    const actual=named[1].trim().toLowerCase(),expected=personLabel.trim().toLowerCase();
    if(!expected||(actual!==expected&&actual!==expected.split(/\s+/)[0]))return {kind:"invalid"};
    line="their "+named[2];
  }
  const match=imperative.exec(line)??direct.exec(line);
  if(!match)return {kind:"none"};
  const field:AssertableContactField=/title/i.test(match[1])?"Title":/company|employer/i.test(match[1])?"Company":/^linkedin/i.test(match[1])?"LinkedIn":/email/i.test(match[1])?"Email":"Location";
  // "The company is named X" and "The company is called X" assert the
  // same value as "The company is X". Do not strip those words from a
  // literal colon assignment or a quoted company name.
  const raw=field==="Company"&&/\b(?:company(?: name)?|employer)\s+is\s+(?:named|called)\s+/i.test(line)
    ?match[2].replace(/^(?:named|called)\s+/i,""):match[2];
  const value=unquote(raw);
  if(field==="LinkedIn")return safeProfileUrl(value)?{kind:"assertion",field,value}:{kind:"invalid"};
  if(field==="Email"){
    // A sentence-ending period is punctuation, not part of an address.
    const address=value.replace(/\.$/,"");
    return safeContactEmail(address)?{kind:"assertion",field,value:address}:{kind:"invalid"};
  }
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
/** All nonempty lines must be explicit, valid assignments. Mixed prose and
 * repeated/contradictory fields never produce a partial update. */
export function parseContactAssertions(text:string,personLabel=""):
  {kind:"none"|"invalid"}|{kind:"assertions";assertions:Assertion[]} {
  const lines=text.trim().split(/\r?\n/).map(line=>line.trim()).filter(Boolean);
  if(!lines.length||lines.length>5||text.length>2000)return {kind:"none"};
  const parsed=lines.map(line=>parseContactAssertion(line,personLabel));
  if(parsed.every(item=>item.kind==="none"))return {kind:"none"};
  if(parsed.some(item=>item.kind!=="assertion"))return {kind:"invalid"};
  const assertions=parsed.flatMap(item=>item.kind==="assertion"?[{field:item.field,value:item.value}]:[]);
  if(new Set(assertions.map(item=>item.field)).size!==assertions.length)return {kind:"invalid"};
  return {kind:"assertions",assertions};
}

export function contactAssertionsOfSource(source:RelationshipSource):ContactFieldAssertion[]{
  if(source.source!=="manual"||!source.id.startsWith("contact-assertion:")||
     !requestPattern.test(source.id.slice("contact-assertion:".length)))return [];
  if(source.contactAssertion&&source.contactAssertions)return [];
  const items=source.contactAssertion?[source.contactAssertion]:source.contactAssertions;
  if(!Array.isArray(items)||!items.length||items.length>5)return [];
  if(items.some(assertion=>!assertion||
    !["Title","Company","Location","LinkedIn","Email"].includes(assertion.field)||
    typeof assertion.value!=="string"||!assertion.value.trim()||
    (assertion.field==="LinkedIn"?!safeProfileUrl(assertion.value):assertion.field==="Email"?!safeContactEmail(assertion.value):assertion.value.length>120)||
    !Number.isFinite(Date.parse(assertion.confirmedAt))))return [];
  if(new Set(items.map(assertion=>assertion.field)).size!==items.length)return [];
  return items;
}
export function isContactAssertionSource(source:RelationshipSource):boolean{
  return contactAssertionsOfSource(source).length>0;
}
export function latestContactAssertions(record:RelationshipRecord,today:string){
  const result=new Map<AssertableContactField,RelationshipSource & {contactAssertion:ContactFieldAssertion}>();
  // Sources are appended in atomic write order. Use the confirmation instant,
  // not an encounter date, with write order for ties.
  for(const source of record.sources){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(source.observedAt)||source.observedAt>today)continue;
    for(const assertion of contactAssertionsOfSource(source)){
      const prior=result.get(assertion.field);
      if(!prior||Date.parse(prior.contactAssertion.confirmedAt)<=Date.parse(assertion.confirmedAt))
        result.set(assertion.field,{...source,contactAssertion:assertion});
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
  const {person,source}=hits[0],parsed=parseContactAssertions(input.text,person.personLabel);
  const saved=contactAssertionsOfSource(source).map(({field,value})=>({field,value}));
  if(person.id!==input.contextRelationshipId||!saved.length||parsed.kind!=="assertions"||
      JSON.stringify(saved)!==JSON.stringify(parsed.assertions))return {kind:"conflict"};
  return {kind:"saved",relationshipId:person.id};
}

/** Append independent explicit evidence. Never mutate an encounter or
 * historical observation. One atomic receipt binds the full batch. */
export function applyContactAssertion(record:RelationshipRecord,text:string,requestId:string,now=new Date(),timeZone=process.env.RELATIONSHIP_USER_TIME_ZONE??"America/Denver"){
  if(!requestPattern.test(requestId))throw new Error("Invalid correction request.");
  const parsed=parseContactAssertions(text,record.personLabel);
  if(parsed.kind!=="assertions")throw new Error("Explicit valid contact field assignments are required.");
  const prior=priorContactAssertionReceipt([record],{text,submissionId:requestId,contextRelationshipId:record.id});
  if(prior.kind==="saved")return {record,duplicate:true as const};
  if(prior.kind==="conflict")throw new Error("This confirmation request belongs to different material.");
  const assertions=parsed.assertions.map(assertion=>({...assertion,confirmedAt:now.toISOString()}));
  const source:RelationshipSource={
    id:contactAssertionSourceId(requestId),source:"manual",label:"Contact detail confirmed by you",
    observedAt:captureLocalDay(now.toISOString(),timeZone),
    ...(assertions.length===1?{contactAssertion:assertions[0]}:{contactAssertions:assertions}),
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

import type {RelationshipRecord} from "./relationship-record";
import type {CityLookup} from "./geonames-lookup";
import {resolveNetworkRadiusQuery} from "./network-radius";
import type {DirectoryQuestionResult} from "./network-directory";
import type {AnswerEvidence} from "./relationship-entry";
import {parseNetworkEmployerQuery,findNetworkEmployerMatches} from "./network-employer-lookup";
import {memorySearchIntent} from "./network-query-intent";
import {findNetworkMemories} from "./network-memory-lookup";
import {parseNetworkRoleQuery,findNetworkRoleMatches} from "./network-role-lookup";

const unsupported=(message:string):DirectoryQuestionResult=>({state:"unsupported",message});
type RankedEvidence={rank:number;evidence:AnswerEvidence};
type Mode="latest"|"former"|"ever";

function applied(kind:"employer"|"title"|"interest"|"experience",subject:string,mode:Mode,hits:RankedEvidence[]):DirectoryQuestionResult{
  // Directory filters describe criteria, not every observation that might
  // be relevant in a Home answer. Default to non-conflicting latest facts;
  // explicitly historical searches are labeled and can include older evidence.
  const included=mode==="latest"?hits.filter(h=>h.rank===0):hits;
  const matches=included.flatMap(({evidence:e})=>e.relationshipId?[{
    id:e.relationshipId,value:e.value,status:e.status??"",observedAt:e.observedAt,
  }]:[]);
  const label=(mode==="latest"?"Recorded "+kind:mode==="former"?"Former "+kind:kind==="title"?"Title history":kind==="employer"?"Employer history":kind==="interest"?"Interest":"Experience")+": "+subject;
  const omitted=hits.length-included.length;
  return {state:"applied",criterion:{kind:"recorded",key:kind+":"+mode+":"+subject.trim().toLowerCase(),label,mode,matches},
    ...(omitted?{note:omitted+" "+(omitted===1?"person has":"people have")+" other or conflicting "+kind+" evidence that is not included in this latest-recorded filter."}:{})};
}

/** Share the Home matchers, without Home's 50-result answer-display limit.
 * Never send records, source labels or transcript contents to the client. */
export function resolveDirectoryQuestion(text:string,people:readonly RelationshipRecord[],today:string,lookup?:CityLookup,selectedCityId?:number):DirectoryQuestionResult{
  if(typeof text!=="string"||!text.trim()||text.length>180||/[\r\n]/.test(text))
    return unsupported("Ask one short question about a saved employer, job title or geographic radius.");
  const radius=resolveNetworkRadiusQuery(text,people,today,lookup,selectedCityId);
  if(radius)return radius;
  const memory = memorySearchIntent(text);
  if (memory) return applied(memory.kind,memory.topic,"ever",findNetworkMemories(memory,people,today).map(evidence => ({rank:0,evidence})));
  const employer=parseNetworkEmployerQuery(text);
  if(employer){
    if("message" in employer)return unsupported(employer.message);
    return applied("employer",employer.company,employer.mode,findNetworkEmployerMatches(employer,people,today));
  }
  const role=parseNetworkRoleQuery(text);
  if(role){
    if("message" in role)return unsupported(role.message);
    return applied("title",role.role.title,role.mode,findNetworkRoleMatches(role,people,today));
  }
  return unsupported("I can currently filter by saved employers, job titles and a radius around a specified city. Use the location and contact-date filters to refine your results. No criteria changed.");
}

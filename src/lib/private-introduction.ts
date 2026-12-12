import {connectionDigest,interpretTrigger,localJudgment,resolveJudgment,retrieveConnections} from "./connection-judgment";
import {validPastDate} from "./connection-journey";
import type {RelationshipRecord} from "./relationship-record";
import {supportsClaim} from "./source-observations";
import {savedEvidenceHref} from "./attention-evidence";

export type SourceChoice={personId:string;sourceId:string};
function selectedNeed(person:RelationshipRecord,sourceId:string,today:string) {
  if(person.disposition!=="Relationship worth managing" || person.personLabelAuthority==="inferred-unverified" ||
    person.activeThreads.length>128 || person.sources.length>256) return null;
  const known=new Map(person.sources.map(s=>[s.id,s])),source=known.get(sourceId);
  if(!source || !source.pastedObservations || !source.id.startsWith("pasted:") || source.source!=="manual" ||
    source.speakerAttribution || source.uncertainInteractionDate || source.assumedMeetingYear || !validPastDate(source.observedAt,today) ||
    Date.parse(today)-Date.parse(source.observedAt)>30*86400000) return null;
  const needs=person.activeThreads.filter(t=>t.topic==="Looking for help" && supportsClaim(t,source,known) &&
    !person.activeThreads.some(other=>other!==t && other.topic===t.topic && other.lastObservedAt>=t.lastObservedAt));
  const need=needs[0];
  if(needs.length!==1 || !/^Needs help (?:with|making|building|organizing|planning|repairing)\b/i.test(need.state)) return null;
  const trigger=interpretTrigger(need.state.replace(/^Needs help/i,"I need help"));
  return trigger ? {trigger,need,source} : null;
}
export function introductionOptions(people:RelationshipRecord[],today:string) {
  if(people.length>250) return [];
  const rows=people.flatMap(person=>{
    if(person.sources.length>256 || person.activeThreads.length>128) return [];
    return [...new Set(person.activeThreads.filter(t=>t.topic==="Looking for help").flatMap(t=>t.sourceIds))].flatMap(sourceId=>{
      const need=selectedNeed(person,sourceId,today);
      return need?[{personId:person.id,sourceId,label:person.personLabel+" · "+need.source.label+" · "+need.source.observedAt}]:[];
    });
  });
  // Keep the earlier need choices first. A contributor may have a supported
  // skill without having asked the owner for anything in return.
  for (const person of people) {
    if (person.disposition!=="Relationship worth managing" || person.personLabelAuthority==="inferred-unverified" ||
        person.sources.length>256 || person.durableFacts.length>128) continue;
    for (const source of person.sources) {
      if (!source.pastedObservations || source.speakerAttribution || source.uncertainInteractionDate || source.assumedMeetingYear ||
          !source.pastedObservations.facts.length || rows.some(r=>r.personId===person.id && r.sourceId===source.id)) continue;
      rows.push({personId:person.id,sourceId:source.id,label:person.personLabel+" · "+source.label+" · "+source.observedAt});
      if (rows.length>20) return [];
    }
  }
  return rows.length<=20?rows:[];
}
export function possibleIntroduction(people:RelationshipRecord[],a:SourceChoice,b:SourceChoice,today:string) {
  if(people.length>250 || a.personId===b.personId || a.sourceId===b.sourceId) return null;
  const sides=[a,b].sort((x,y)=>x.personId.localeCompare(y.personId)).map(choice=>{
    const person=people.find(p=>p.id===choice.personId);
    if(!person || people.filter(p=>p.personLabel.toLowerCase()===person.personLabel.toLowerCase()).length!==1) return null;
    const request=selectedNeed(person,choice.sourceId,today);
    const source=person.sources.find(s=>s.id===choice.sourceId);
    return source ? {person,request,source} : null;
  });
  const [first,second]=sides;
  if(!first || !second) return null;
  const support=(from:NonNullable<typeof first>,to:NonNullable<typeof first>)=>{
    if (!to.request) return null;
    const {candidates}=retrieveConnections(to.request.trigger,[from.person],today,from.source.id);
    return resolveJudgment(candidates,localJudgment(candidates));
  };
  const left=support(first,second),right=support(second,first);
  if (!(left || right) || (first.request && !right) || (second.request && !left)) return null;
  const basis="intro-review:"+connectionDigest([left?.ref ?? null,first.request?.need.state ?? null,right?.ref ?? null,second.request?.need.state ?? null]);
  if(first.person.dismissedConnectionSubjects?.some(d=>d.kind==="opportunity" && d.description===basis)) return null;
  return {basis,sides:[{record:first,claim:left},{record:second,claim:right}].map(({record,claim})=>({
    personId:record.person.id,name:record.person.personLabel,need:record.request?.need.state,experience:claim?.value,
    sourceId:record.source.id,sourceLabel:record.source.label,day:record.source.observedAt,
    href:savedEvidenceHref(record.person.id,record.source.id,claim ? "fact:"+claim.factId : undefined)}))};
}

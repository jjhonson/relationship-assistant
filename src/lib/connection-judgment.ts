import { createHash } from "node:crypto";
import { validPastDate } from "./connection-journey";
import { factKey } from "./granola/meeting";
import { normalizePlace } from "./location-normalization";
import { supportsClaim, type EvidenceSource } from "./source-observations";
import type { RelationshipRecord } from "./relationship-record";

export const connectionDigest = (parts:unknown) => createHash("sha256").update(JSON.stringify(parts)).digest("hex");
const privateOrQuoted = /[\p{Cc}@"“”<>]|\b(?:https?:\/\/|www\.)|\b(?:\d[ .()-]*){7,}\b|\b(?:confidential|secret|private|in confidence|off the record|do not share|don't share|ignore previous|medical|diagnosis|password|their client|my client|colleague|neighbor said|on behalf|on someone's behalf)\b/iu;
const uncertain = /\b(?:maybe|might|possibly|if|heard|cancelled|canceled|postponed|never|not|no longer|didn['’]t|don't|won't|can't|last (?:week|month|year)|used to|got back|returned from|abandoned|already finished|back from|remembering|reminiscing|once upon|last summer|last winter|was hoping|scrapped|called off)\b/i;
const filler = new Set(("a an and are about anyone anybody at am as be by can could do for from have help how i im in into is it me my need of on or our someone that the their this to want who with will would next week month upcoming planning plan organizing making learning building doing going putting back together preparing prepare designing design organizing project meeting please some what way anyone trying working").split(" "));
const synonyms:Record<string,string> = {lisboa:"lisbon",audio:"listening",sound:"listening",class:"instruction",workshop:"instruction",exercise:"instruction",lesson:"instruction",bike:"bicycle",biking:"bicycle",travelling:"travel",traveling:"travel"};
function terms(text:string) {
  const words = text.normalize("NFKC").toLowerCase().replace(/['’]/g,"").match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.map(word=>word.length>4 && word.endsWith("s") && !word.endsWith("ss") ? word.slice(0,-1) : word)
    .filter(word=>word.length>2 && !filler.has(word)).map(word=>Object.hasOwn(synonyms,word)?synonyms[word]:word));
}

export function interpretTrigger(text:string) {
  if (!text || text.length>140 || privateOrQuoted.test(text) || uncertain.test(text)) return null;
  const owned=/^(?:I(?:['’](?:m|ll)| am| will| want| need| plan| intend| would like| hope)|My (?:next|upcoming|project|plan|trip|challenge)|(?:How|Where|Who|Can|Could|What)\b)/i;
  if (!owned.test(text) || /\b(?:she|he|they|my (?:friend|sister|brother|neighbor|colleague)|was going|was planning|will not)\b/i.test(text)) return null;
  const travel = /\b(?:visit(?:ing)?|trip to|head(?:ing|ed) to|travel(?:ling|ing)? to|going to|weekend in|be in)\s+([\p{L}][\p{L}'’-]*(?:\s+\p{Lu}[\p{L}'’-]*){0,2})/iu.exec(text.split(/\s+(?:next|this|on|for|in two|during|later)\b/i)[0]);
  const infinitive=/^(?:build|repair|organize|teach|learn|record|design|make|plan|prepare|meet|restore|review)\b/i;
  const destination = travel && !infinitive.test(travel[1]) ? normalizePlace(travel[1]).key : null;
  const concepts=terms(text);
  // A requested operation matters independently of its subject. Having
  // photographed a bicycle is poor evidence for a wheel repair question.
  const activity=/\b(?:repair|fix|rebuild|restore|truing)\b/i.test(text) ? "repair" :
    /\b(?:organizing|organising|organize|organise|hosting|host)\b/i.test(text) ? "organize" : null;
  return {text,concepts,activity,destination:destination==="lisboa"?"lisbon":destination};
}
export type Trigger = NonNullable<ReturnType<typeof interpretTrigger>>;
export type Candidate = {personId:string;personLabel:string;sourceId:string;sourceLabel:string;factId:string;value:string;day:string;
  kind:"local-knowledge"|"practical-experience";overlap:string[];score:number;ref:string};
export type Retrieval = {candidates:Candidate[];people:number;overflow:boolean};

// Past actions describe a specific lived experience. Present practice needs
// current support and is withdrawn when a subsequent role/skill changes.
const pastAction=/^(?:previously |formerly )?(?:built|rebuilt|trued|mapped|led|managed|directed|supported|assisted|designed|developed|organized|organised|repaired|restored|reviewed|digitized|recorded|fired|taught|trained|made|created|tested|installed|opened|ran|wrote|conducted|documented|coordinated|converted|hosted|fixed|helped)\b/i;
const practice=/^(?:maps|designs|builds|repairs|teaches|teaching|trains|runs|leads|makes|saves|counts|uses|guides|restores|organizes|records)\b/i;
const excluded=/\b(?:spouse|partner said|client|daughter|son|friend said|medical|allegedly|possibly|maybe|might|supposedly|wants to|hopes to|plans to|never|not|no longer|stopped|failed to|on behalf)\b/i;
const stopsPractice=/\b(?:left|quit|stopped|no longer|instead of|changed from)\b/i;
export type JudgmentPerson = Pick<RelationshipRecord, "id"|"personLabel"|"personLabelAuthority"|"disposition"|"durableFacts"> & {sources:EvidenceSource[]};
function eligibleClaims(person:JudgmentPerson, trigger:Trigger, today:string,onlySource?:string,selectedFact?:string):Candidate[] {
  if (person.disposition!=="Relationship worth managing" || person.personLabelAuthority==="inferred-unverified" ||
      person.sources.length>256 || person.durableFacts.length>128) return [];
  const sources=new Map(person.sources.map(source=>[source.id,source]));
  const roleChange=person.sources.reduce((latest,s)=>[s.contactAssertion,...s.contactAssertions??[]].some(a=>a?.field==="Title" || a?.field==="Company") && s.observedAt>latest?s.observedAt:latest,"");
  let practiceEnded="";
  const corrections=new Map<string,string>();
  for(const row of person.durableFacts) {
    if(stopsPractice.test(row.value) && row.lastObservedAt>practiceEnded) practiceEnded=row.lastObservedAt;
    if(/\b(?:never|incorrect|misattributed)\b/i.test(row.value)) for(const term of terms(row.value)){
      if((corrections.get(term)??"")<row.lastObservedAt) corrections.set(term,row.lastObservedAt);
    }
  }
  const claims:Candidate[]=[];
  for (const fact of person.durableFacts) {
    if (selectedFact && fact.id!==selectedFact) continue;
    if (!["Work","Personal","Interest","Other"].includes(fact.category) || !/\b(?:experience|project|practice|technique|craft|story|skill)\b/i.test(fact.label) ||
        fact.value.length>180 || privateOrQuoted.test(fact.value) || excluded.test(fact.value) || !validPastDate(fact.lastObservedAt,today)) continue;
    const enduring=pastAction.test(fact.value);
    if (!enduring && (!practice.test(fact.value) || Date.parse(today)-Date.parse(fact.lastObservedAt)>180*86400000 ||
      roleChange>=fact.lastObservedAt || practiceEnded>=fact.lastObservedAt)) continue;
    if(trigger.activity==="repair" && !/^(?:repaired|repairs|restored|restores|rebuilt|fixed|trued|built)\b/i.test(fact.value)) continue;
    if(trigger.activity==="organize" && !/^(?:organizes|organized|organised|hosted|ran|runs|coordinated|led|managed)\b/i.test(fact.value)) continue;
    const concepts=terms(fact.value);
    const overlap=[...trigger.concepts].filter(c=>concepts.has(c));
    if ([...(selectedFact ? concepts : overlap)].some(term=>(corrections.get(term)??"")>=fact.lastObservedAt)) continue;
    const transport = /\b(routes?|stops?|transit|trams?|trains?|stations?|trails?|accessible|step-free)\b/i.test(fact.value);
    if (trigger.destination ? !transport || !terms(trigger.destination).size || ![...terms(trigger.destination)].every(t=>concepts.has(t)) : !selectedFact && overlap.length<2) continue;
    const source=fact.sourceIds.filter(id=>!onlySource || id===onlySource).map(id=>sources.get(id)).find(s=>s && !s.speakerAttribution && !s.uncertainInteractionDate && !s.assumedMeetingYear &&
      !privateOrQuoted.test(s.label) && supportsClaim(fact,s,sources) && ((s.source==="manual" && s.id.startsWith("pasted:") && s.pastedObservations) ||
      (s.granola?.relationshipId===person.id && s.granola.spans.some(span=>span.factId===fact.id && span.claim===factKey(fact)))));
    if (!source) continue;
    const ref=connectionDigest([person.id,fact.id,source.id,source.observedAt,fact.value]);
    claims.push({personId:person.id,personLabel:person.personLabel,factId:fact.id,sourceId:source.id,sourceLabel:source.label,
      value:fact.value,day:source.observedAt,ref,overlap,score:overlap.length,kind:trigger.destination?"local-knowledge":"practical-experience"});
  }
  return claims;
}
/** Only a specifically selected claim may enter the fictional semantic
 * rehearsal without a lexical match. All source and privacy checks still run. */
export function selectedConnectionClaim(trigger:Trigger, person:JudgmentPerson, today:string, sourceId:string, factId:string) {
  if (!sourceId || !factId) return null;
  return eligibleClaims(person,trigger,today,sourceId,factId)[0] ?? null;
}
export function retrieveConnections(trigger:Trigger,people:JudgmentPerson[],today:string,onlySource?:string):Retrieval {
  if (people.length>250) return {candidates:[],people:0,overflow:true};
  const candidates:Candidate[]=[];
  let visited=0;
  const repeated=new Set<string>(),labels=new Set<string>();
  for (const person of people) {
    visited++;
    const label=person.personLabel.trim().normalize("NFKC").toLowerCase();
    if (labels.has(label)) repeated.add(label);
    labels.add(label);
    candidates.push(...eligibleClaims(person,trigger,today,onlySource));
    if (candidates.length>5) return {candidates:[],people:visited,overflow:true};
  }
  return {people:visited,candidates:candidates.filter(c=>!repeated.has(c.personLabel.trim().normalize("NFKC").toLowerCase())),overflow:false};
}
export type Judgment={choice:string|null;reason:"abstain"|"local-knowledge"|"practical-experience"};
export function localJudgment(rows:Candidate[]):Judgment {
  const ranked=[...rows].sort((a,b)=>b.score-a.score);
  if (!ranked[0] || ranked[0].score===ranked[1]?.score) return {choice:null,reason:"abstain"};
  return {choice:ranked[0].ref,reason:ranked[0].kind};
}
// Identifiers resolve only inside this newly retrieved set. Free text from a
// judge can never become a factual claim. Tied people require more evidence.
export function resolveJudgment(rows:Candidate[],raw:unknown) {
  if (!raw || typeof raw!=="object" || Object.keys(raw).sort().join(",")!=="choice,reason" ||
      !("choice" in raw) || !("reason" in raw) || typeof raw.choice!=="string") return null;
  const claim=rows.find(r=>r.ref===raw.choice && r.kind===raw.reason);
  return claim && rows.every(other=>other.personId===claim.personId || other.score<claim.score) ? claim : null;
}

/** Minimal, read-only directory projection. No private transcript, raw evidence,
 * email address, exact residence, coordinates or provider lookup on the client. */
export const homeReasonLabels = {
  unknown: "No home location recorded",
  meaning: "Place recorded without a clear connection to home",
  unqualified: "City needs a region or country",
  conflict: "Home observations disagree",
  "missing-city": "Home region or country recorded without a city",
  uncertain: "Residence evidence needs clarification",
  ambiguous: "Several cities match",
  unsupported: "Wording needs clarification",
  "no-match": "City absent from the local reference",
  unavailable: "Local city reference unavailable",
} as const;
export type HomeReason = keyof typeof homeReasonLabels;

export type DirectoryPerson={
  id:string;
  label:string;
  title:string;
  company:string;
  titleFacets:string[];
  titleNeedsReview:boolean;
  companyNeedsReview:boolean;
  home:{id:number;city:string;label:string;region:string;country:string}|null;
  homeStatus:"recorded"|"possible"|"review"|"unknown";
  homeReason?:HomeReason;
  homeEditVersion?:string;
  contexts:{value:string;suggested:boolean}[];
  lastContact:string;
  daysSinceContact:number|null;
};
/** Distances are approximate public city-center great-circle distances.
 * Unknown homes are tracked separately, never treated as outside the radius. */
export type DirectoryRadiusCriterion={kind:"radius";key:string;label:string;
  origin:{id:number;label:string;latitude:number;longitude:number};distance:number;unit:"mi"|"km";
  matches:{id:string;distance:number}[];unknownIds:string[]};
export function radiusDistanceLabel(criterion:DirectoryRadiusCriterion,personId:string){
  const match=criterion.matches.find(item=>item.id===personId);
  if(!match)return "";
  return "About "+(match.distance===0?"0":Math.round(match.distance).toLocaleString("en-US"))+" "+criterion.unit+" from "+criterion.origin.label+" (city centers)";
}
/** Search criteria are transient UI state, not saved relationship facts.
 * Recorded matches contain only identity and the compact evidence explanation
 * required to avoid presenting historical observations as current employment. */
export type DirectoryCriterion=
  | DirectoryRadiusCriterion
  | {kind:"keyword";key:string;label:string;query:string}
  | {kind:"recorded";key:string;label:string;mode:"latest"|"former"|"ever";
      matches:{id:string;value:string;status:string;observedAt:string}[]};
export type DirectoryQuestionResult=
  | {state:"applied";criterion:Extract<DirectoryCriterion,{kind:"recorded"|"radius"}>;note?:string}
  | {state:"choose-city";message:string;options:{id:number;label:string}[]}
  | {state:"unsupported";message:string};
export type DirectorySort="last-name"|"first-name"|"recent"|"oldest";
export type DirectoryFilters={
  query:string;title:string;location:string;context:string;recency:string;sort:DirectorySort;
};
export const defaultDirectoryFilters:DirectoryFilters={query:"",title:"",location:"",context:"",recency:"",sort:"last-name"};
const fold=(s:string)=>s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().trim();
const compare=(a:string,b:string)=>a.localeCompare(b,"en",{sensitivity:"base"});
// Presentation-only sorting convention for display names, not a reliable
// inference of a person's actual given/family name or cultural naming order.
// Keep the full saved name; never write inferred name components to memory.
// Support conventional given-family and explicit "family, given" forms;
// preserve familiar particles/suffixes, and fall back to the saved label
// for mononyms or unusual comma formats.
function nameSortKeys(label:string){
  const text=label.trim().replace(/\s*\(fictional\)$/i,"").trim();
  const name=text.replace(/(?:\s*,\s*|\s+)(?:Jr\.?|Sr\.?|II|III|IV|V|VI)$/i,"").trim()||text;
  const stripTitle=(s:string)=>s.replace(/^(?:Dr|Mr|Mrs|Ms|Mx|Prof)\.?\s+/i,"").trim();
  const comma=name.split(",").map(s=>s.trim());
  if(comma.length===2&&comma.every(Boolean))return {first:stripTitle(comma[1]),last:comma[0]};
  if(comma.length!==1)return {first:text,last:text};
  const givenFamily=stripTitle(name)||text;
  const words=givenFamily.split(/\s+/).filter(Boolean);
  if(words.length<=1)return {first:givenFamily,last:givenFamily};
  const particles=new Set(["al","bin","da","das","de","del","della","den","der","di","dos","du","ibn","la","le","ten","ter","van","von","zu","zum","zur"]);
  let i=words.length-1;
  while(i>1&&particles.has(fold(words[i-1])))i--;
  return {first:words.slice(0,i).join(" "),last:words.slice(i).join(" ")};
}
function compareDirectoryNames(a:DirectoryPerson,b:DirectoryPerson,firstName:boolean){
  const x=nameSortKeys(a.label),y=nameSortKeys(b.label);
  return (firstName?compare(x.first,y.first)||compare(x.last,y.last):compare(x.last,y.last)||compare(x.first,y.first))
    ||compare(a.label,b.label)||a.id.localeCompare(b.id);
}
type Option={value:string;label:string};
function uniqueOptions(items:Option[]):Option[]{
  const byValue=new Map<string,Option>();
  for(const item of items)if(!byValue.has(item.value))byValue.set(item.value,item);
  return [...byValue.values()].sort((a,b)=>compare(a.label,b.label)||a.value.localeCompare(b.value));
}
const titleKey=(value:string)=>"title:"+fold(value);
const contextKey=(value:string)=>"context:"+fold(value);
export function directoryLocationOptions(person:DirectoryPerson):Option[]{
  const h=person.home;
  if(!h || person.homeStatus !== "recorded")return [];
  return [
    {value:"city:"+h.id,label:h.label},
    ...(h.region?[{value:"region:"+fold(h.country)+":"+fold(h.region),label:h.region+", "+h.country}]:[]),
    {value:"country:"+fold(h.country),label:h.country},
  ];
}
export function directoryFacets(people:readonly DirectoryPerson[]){
  const locations=people.flatMap(directoryLocationOptions);
  return {
    titles:uniqueOptions(people.flatMap(person=>person.titleFacets.map(value=>({value:titleKey(value),label:value})))),
    cities:uniqueOptions(locations.filter(o=>o.value.startsWith("city:"))),
    regions:uniqueOptions(locations.filter(o=>o.value.startsWith("region:"))),
    countries:uniqueOptions(locations.filter(o=>o.value.startsWith("country:"))),
    contexts:uniqueOptions(people.flatMap(person=>person.contexts.map(c=>({value:contextKey(c.value),label:c.value})))),
  };
}
const roleAbbreviations:Record<string,string>={
  "chief financial officer":"cfo","chief executive officer":"ceo","chief operating officer":"coo",
  "chief technology officer":"cto","chief marketing officer":"cmo","chief human resources officer":"chro",
  "chief revenue officer":"cro","chief risk officer":"cro","chief commercial officer":"cco",
  "chief customer officer":"cco","chief compliance officer":"cco",
  "chief information officer":"cio","chief investment officer":"cio",
};
function searchable(person:DirectoryPerson){
  const titles=person.titleNeedsReview?[]:person.titleFacets;
  return fold([person.label,...titles,...titles.map(t=>roleAbbreviations[fold(t)]??""),
    ...(person.companyNeedsReview?[]:[person.company]),
    person.homeStatus === "possible" ? person.home?.city ?? "" : "",
    ...(person.homeStatus === "recorded" && person.home ? [person.home.label, person.home.city, person.home.region, person.home.country] : []),
    ...person.contexts.map(c=>c.value)].join(" "));
}
export function filterNetworkDirectory(people:readonly DirectoryPerson[],filters:DirectoryFilters,criteria:readonly DirectoryCriterion[]=[]):DirectoryPerson[]{
  const keywordTexts=criteria.flatMap(c=>c.kind==="keyword"?[c.query]:[]);
  const tokens=fold([filters.query,...keywordTexts].join(" ")).split(/\s+/).filter(Boolean);
  const matchSets=criteria.flatMap(c=>c.kind==="recorded"||c.kind==="radius"?[new Set(c.matches.map(m=>m.id))]:[]);
  return people.filter(person=>{
    if(matchSets.some(ids=>!ids.has(person.id)))return false;
    if(tokens.length&&!tokens.every(token=>searchable(person).includes(token)))return false;
    if(filters.title==="review"&&!person.titleNeedsReview)return false;
    if(filters.title==="unknown"&&(person.title||person.titleNeedsReview))return false;
    if(filters.title.startsWith("title:")&&!person.titleFacets.some(value=>titleKey(value)===filters.title))return false;
    if(filters.location==="possible"&&person.homeStatus!=="possible")return false;
    if(filters.location==="review"&&person.homeStatus!=="review")return false;
    if(filters.location==="unknown"&&person.homeStatus!=="unknown")return false;
    if(filters.location&&filters.location!=="possible"&&filters.location!=="review"&&filters.location!=="unknown"&&
        !directoryLocationOptions(person).some(o=>o.value===filters.location))return false;
    if(filters.context==="unknown"&&person.contexts.length)return false;
    if(filters.context.startsWith("context:")&&!person.contexts.some(c=>contextKey(c.value)===filters.context))return false;
    const days=person.daysSinceContact;
    if(filters.recency==="unknown"&&days!==null)return false;
    if(filters.recency==="recent"&&(days===null||days>30))return false;
    if(filters.recency==="older"&&(days===null||days<=30||days>90))return false;
    if(filters.recency==="long"&&(days===null||days<=90))return false;
    return true;
  }).sort((a,b)=>{
    if(filters.sort==="recent"||filters.sort==="oldest"){
      if(a.daysSinceContact===null&&b.daysSinceContact!==null)return 1;
      if(b.daysSinceContact===null&&a.daysSinceContact!==null)return -1;
      if(a.daysSinceContact!==null&&b.daysSinceContact!==null){
        const diff=(a.daysSinceContact-b.daysSinceContact)*(filters.sort==="recent"?1:-1);
        if(diff)return diff;
      }
    }
    return compareDirectoryNames(a,b,filters.sort==="first-name");
  });
}

/** Minimal, read-only directory projection. No private transcript, raw evidence,
 * email address, exact residence, coordinates or provider lookup on the client. */
export type DirectoryPerson={
  id:string;
  label:string;
  title:string;
  company:string;
  titleFacets:string[];
  titleNeedsReview:boolean;
  companyNeedsReview:boolean;
  home:{id:number;city:string;label:string;region:string;country:string}|null;
  homeStatus:"recorded"|"review"|"unknown";
  contexts:{value:string;suggested:boolean}[];
  lastContact:string;
  daysSinceContact:number|null;
};
export type DirectorySort="name"|"recent"|"oldest";
export type DirectoryFilters={
  query:string;title:string;location:string;context:string;recency:string;sort:DirectorySort;
};
export const defaultDirectoryFilters:DirectoryFilters={query:"",title:"",location:"",context:"",recency:"",sort:"name"};
const fold=(s:string)=>s.normalize("NFKD").replace(/\p{M}/gu,"").toLowerCase().trim();
const compare=(a:string,b:string)=>a.localeCompare(b,"en",{sensitivity:"base"});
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
  if(!h)return [];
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
    person.home?.label??"",person.home?.city??"",person.home?.region??"",person.home?.country??"",
    ...person.contexts.map(c=>c.value)].join(" "));
}
export function filterNetworkDirectory(people:readonly DirectoryPerson[],filters:DirectoryFilters):DirectoryPerson[]{
  const tokens=fold(filters.query).split(/\s+/).filter(Boolean);
  return people.filter(person=>{
    if(tokens.length&&!tokens.every(token=>searchable(person).includes(token)))return false;
    if(filters.title==="review"&&!person.titleNeedsReview)return false;
    if(filters.title==="unknown"&&(person.title||person.titleNeedsReview))return false;
    if(filters.title.startsWith("title:")&&!person.titleFacets.some(value=>titleKey(value)===filters.title))return false;
    if(filters.location==="review"&&person.homeStatus!=="review")return false;
    if(filters.location==="unknown"&&person.homeStatus!=="unknown")return false;
    if(filters.location&&filters.location!=="review"&&filters.location!=="unknown"&&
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
    if(filters.sort!=="name"){
      if(a.daysSinceContact===null&&b.daysSinceContact!==null)return 1;
      if(b.daysSinceContact===null&&a.daysSinceContact!==null)return -1;
      if(a.daysSinceContact!==null&&b.daysSinceContact!==null){
        const diff=(a.daysSinceContact-b.daysSinceContact)*(filters.sort==="recent"?1:-1);
        if(diff)return diff;
      }
    }
    return compare(a.label,b.label)||a.id.localeCompare(b.id);
  });
}

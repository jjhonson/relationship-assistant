import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord,type RelationshipRecord} from "./relationship-record";
import {relationshipContactFields} from "./relationship-overview";
import {projectDirectoryPerson} from "./network-directory-projection";
import {createGeoNamesLookup} from "./geonames-lookup";
import {defaultDirectoryFilters as defaults,directoryFacets,filterNetworkDirectory,type DirectoryCriterion} from "./network-directory";
import {addDirectoryCriterion,isDirectoryQuestionDraft,keywordCriterion} from "./directory-query-input";
import {resolveDirectoryQuestion} from "./directory-network-query";

const today="2026-11-30",day="2026-10-01";
const lookup=createGeoNamesLookup({version:1,provider:"GeoNames",dataset:"cities500",license:"CC-BY-4.0",downloadedAt:"2026-11-29T00:00:00Z",records:[
  [1,"Fixtureville","Fixtureville","US","United States","USA","CO","Colorado","Colorado","Example County","Example County",40,-105,1000],
  [2,"Fixtureville","Fixtureville","US","United States","USA","NY","New York","New York","Other County","Other County",42,-74,1000],
  [3,"Sample City","Sample City","US","United States","USA","CO","Colorado","Colorado","Example County","Example County",39,-104,1000],
]});
function person(id:string,label:string,contact:string|null,context?:"Former colleague"|"Recruiter"){
  const p=createManualRelationshipRecord(label,context,undefined,new Date(day+"T12:00:00Z"));p.id=id;p.lastInteractionAt=contact;return p;
}
function fact(p:RelationshipRecord,category:"Work"|"Location"|"Personal",label:string,value:string,date=day){
  const id="fixture:"+p.sources.length;
  p.sources.push({id,source:"manual",label:"Fictional evidence",observedAt:date});
  p.durableFacts.push({id,label,category,value,sourceIds:[id],firstObservedAt:date,lastObservedAt:date});
}
const a=person("a","Avery Fictional","2026-11-20","Former colleague");
fact(a,"Work","Title","CFO");fact(a,"Work","Company","Example Labs");fact(a,"Location","Home city","Fixtureville, CO");
fact(a,"Personal","Email","private@example.test");
const b=person("b","Rowan Fictional","2026-05-01","Former colleague");
fact(b,"Work","Title","Co-founder");fact(b,"Work","Company","Sample Works");fact(b,"Location","Home city","Sample City, CO");
const c=person("c","Casey Fictional",null,"Recruiter");
fact(c,"Location","Work city","Fixtureville, CO");fact(c,"Location","Profile location","Sample City, CO");
const d=person("d","Drew Fictional","2026-10-02");
fact(d,"Location","Home city","Fixtureville");fact(d,"Work","Title","CFO");fact(d,"Work","Title","CTO");
const e=person("e","Avery Fictional",null);
const original=[b,d,a,e,c];
const people=original.map(p=>projectDirectoryPerson(p,today,lookup));
const ids=(filters:Partial<typeof defaults>={})=>filterNetworkDirectory(people,{...defaults,...filters}).map(p=>p.id);
describe("source-backed network directory",()=>{
  it("preserves every identity, defaults to alphabetical surname-style ordering and never mutates records",()=>{
    expect(ids()).toEqual(["a","e","c","d","b"]);
    expect(original.map(p=>p.id)).toEqual(["b","d","a","e","c"]);
    expect(JSON.stringify(people)).not.toContain("private@example.test");
    expect(JSON.stringify(people)).not.toContain("latitude");
  });
  it("offers surname-style and given-name sorting without rewriting saved labels",()=>{
    const names=[
      {id:"z",label:"Avery Zed"},
      {id:"a",label:"Rowan Able"},
      {id:"d",label:"Taylor de la Cruz"},
      {id:"m",label:"Jamie Morgan, Jr."},
      {id:"n",label:"Ng, Alex"},
      {id:"c",label:"Cher"},
      {id:"m2",label:"Jamie Morgan, Jr."},
      {id:"s",label:"Dr. Sam Porter (fictional)"},
    ].map(n=>({...people[0],...n,daysSinceContact:null}));
    const before=JSON.stringify(names);
    expect(filterNetworkDirectory(names,defaults).map(p=>p.id)).toEqual(["a","c","d","m","m2","n","s","z"]);
    expect(filterNetworkDirectory(names,{...defaults,sort:"first-name"}).map(p=>p.id)).toEqual(["n","z","c","m","m2","a","s","d"]);
    expect(filterNetworkDirectory(names,{...defaults,sort:"oldest"}).map(p=>p.id)).toEqual(["a","c","d","m","m2","n","s","z"]);
    expect(JSON.stringify(names)).toBe(before);
  });
  it("searches names, role aliases, employers and qualified geographic names together",()=>{
    expect(ids({query:"CFO Colorado"})).toEqual(["a"]);
    expect(ids({query:"example labs"})).toEqual(["a"]);
    expect(ids({query:"founder"})).toEqual(["b"]);
    expect(ids({query:"Avery fictional"})).toEqual(["a","e"]);
    expect(ids({query:"missing"})).toEqual([]);
  });
  it("combines city, region, context, title and recency filters",()=>{
    const f=directoryFacets(people);
    expect(f.cities.map(x=>x.label)).toEqual(["Fixtureville, CO","Sample City, CO"]);
    const region=f.regions[0].value;
    expect(ids({location:region,context:"context:former colleague",recency:"long"})).toEqual(["b"]);
    expect(ids({location:"city:1",title:"title:chief financial officer"})).toEqual(["a"]);
    expect(ids({location:region,title:"title:co-founder"})).toEqual(["b"]);
  });
  it("does not equate work or profile location, bare ambiguous city or conflicting titles with known current attributes",()=>{
    expect(ids({location:"unknown"})).toEqual(["e","c"]);
    expect(ids({location:"review"})).toEqual(["d"]);
    expect(ids({title:"review"})).toEqual(["d"]);
    expect(ids({title:"unknown"})).toEqual(["e","c"]);
    expect(ids({query:"Fixtureville"})).toEqual(["a"]);
  });
  it("sorts known dates chronologically with unknown dates last in both directions",()=>{
    expect(ids({sort:"recent"})).toEqual(["a","d","b","e","c"]);
    expect(ids({sort:"oldest"})).toEqual(["b","d","a","e","c"]);
    expect(ids({recency:"unknown"})).toEqual(["e","c"]);
    expect(ids({recency:"older"})).toEqual(["d"]);
  });
  it("groups alternate residence wording with confirmed evidence, and holds a real contradiction", () => {
    const p = person("confirmed", "Fictional Lane", null);
    p.sources.push({ id: "contact-assertion:11111111-1111-4111-8111-111111111111", source: "manual", observedAt: day, label: "Owner confirmation",
      contactAssertion: {field:"Location", value:"Fixtureville, CO", confirmedAt:day+"T18:00:00Z"} });
    const wording = "Fixtureville, Colorado, USA (Sample City metro area)";
    fact(p, "Location", "Home city", wording, "2026-10-02");
    expect(projectDirectoryPerson(p,today,lookup)).toMatchObject({home:{id:1},homeStatus:"recorded"});
    const home = relationshipContactFields(p,today,lookup).find(f => f.label === "Location");
    expect(home?.primary?.observations.map(s => s.originalValue)).toContain(wording);
    expect(home?.userConfirmedOn).toBe(day);
    fact(p, "Location", "Home city", "Fixtureville, NY", "2026-10-03");
    expect(projectDirectoryPerson(p,today,lookup)).toMatchObject({home:null,homeStatus:"review"});
    expect(relationshipContactFields(p,today,lookup).find(f => f.label === "Location")?.newerContradiction).toBe(true);
  });
  it("marks inferred context and uses explicit labels instead when present",()=>{
    const p=person("p","Taylor Fictional",null);
    fact(p,"Work","Company","Example");
    p.inferredRelationshipContexts=[{value:"Professional contact",sourceIds:[p.durableFacts[0].sourceIds[0]],lastSuggestedAt:day,verification:"Unverified"}];
    expect(projectDirectoryPerson(p,today,lookup).contexts).toEqual([{value:"Professional contact",suggested:true}]);
    p.relationshipContexts=["Former colleague"];
    expect(projectDirectoryPerson(p,today,lookup).contexts).toEqual([{value:"Former colleague",suggested:false}]);
  });
  it("does not show suggestions backed only by future-dated sources",()=>{
    const p=person("p","Taylor Fictional",null);
    fact(p,"Work","Company","Example","2026-12-01");
    p.inferredRelationshipContexts=[{value:"Professional contact",sourceIds:p.durableFacts[0].sourceIds,lastSuggestedAt:day,verification:"Unverified"}];
    expect(projectDirectoryPerson(p,today,lookup).contexts).toEqual([]);
  });
  it("intersects submitted questions, keyword criteria, existing facets and sort without merging duplicate names",()=>{
    const q=resolveDirectoryQuestion("Which CFOs do I know?",original,today);
    if(q.state!=="applied")throw new Error(q.message);
    expect(q.criterion.matches.map(m=>m.id)).toEqual(["a"]);
    expect(q.note).toContain("1 person");
    const company=resolveDirectoryQuestion("Who do I know at Example Labs?",original,today);
    if(company.state!=="applied")throw new Error(company.message);
    const criteria=addDirectoryCriterion([q.criterion],company.criterion);
    expect(filterNetworkDirectory(people,{...defaults,context:"context:former colleague",location:"city:1"},criteria).map(p=>p.id)).toEqual(["a"]);
    expect(filterNetworkDirectory(people,{...defaults,recency:"long"},criteria)).toEqual([]);
    expect(filterNetworkDirectory(people,defaults,[...criteria,keywordCriterion("Rowan")])).toEqual([]);
    expect(filterNetworkDirectory(people,defaults,[keywordCriterion("Avery")]).map(p=>p.id)).toEqual(["a","e"]);
    expect(addDirectoryCriterion(criteria,q.criterion)).toHaveLength(2);
    expect(filterNetworkDirectory(people,defaults,[])).toHaveLength(5);
  });
  it("keeps no-match distinct from unsupported questions and marks explicit history",()=>{
    const missing=resolveDirectoryQuestion("Who do I know at Missing Company?",original,today);
    expect(missing).toMatchObject({state:"applied",criterion:{matches:[]}});
    if(missing.state==="applied")expect(filterNetworkDirectory(people,defaults,[missing.criterion])).toEqual([]);
    expect(resolveDirectoryQuestion("Who do I know near Boston?",original,today)).toMatchObject({state:"unsupported"});
    expect(resolveDirectoryQuestion("Which CROs do I know?",original,today)).toMatchObject({state:"unsupported"});
    const former=person("past","Former executive",null);
    fact(former,"Work","Former employer","Example Labs");
    const historical=resolveDirectoryQuestion("Who do I know who used to work at Example Labs?",[former],today);
    expect(historical).toMatchObject({state:"applied",criterion:{mode:"former",matches:[{id:"past",status:"Explicitly recorded former employer"}]}});
    expect(JSON.stringify(historical)).not.toContain("Fictional evidence");
    expect(resolveDirectoryQuestion("Who do I know at Example Labs?",[former],today)).toMatchObject({state:"applied",criterion:{matches:[]}});
  });
  it("does not truncate directory criteria to the Home answer-display limit",()=>{
    const records=Array.from({length:55},(_,i)=>{const p=person("many-"+i,"Fictional "+i,null);fact(p,"Work","Company","Example Labs");return p;});
    const result=resolveDirectoryQuestion("Who do I know at Example Labs?",records,today);
    if(result.state!=="applied")throw new Error(result.message);
    expect(result.criterion.matches).toHaveLength(55);
  });
  it("keeps question drafts separate from live keyword search",()=>{
    for(const text of ["Who","Which CFOs do I know?","Who do I know near Boston?","Do I know a CEO?"])expect(isDirectoryQuestionDraft(text)).toBe(true);
    for(const text of ["Avery","CFO","Example Labs","Denver, CO"])expect(isDirectoryQuestionDraft(text)).toBe(false);
    const criteria:DirectoryCriterion[]=[keywordCriterion("Avery")];
    expect(filterNetworkDirectory(people,defaults,criteria).map(p=>p.id)).toEqual(["a","e"]);
  });
  it("does not guess when reference is absent or residence has contradictory latest evidence",()=>{
    expect(projectDirectoryPerson(a,today,()=>({kind:"unavailable"})).homeStatus).toBe("review");
    const p=person("p","Taylor Fictional",null);
    fact(p,"Location","Home city","Fixtureville, CO");fact(p,"Location","Home city","Sample City, CO");
    expect(projectDirectoryPerson(p,today,lookup).home).toBeNull();
  });
});

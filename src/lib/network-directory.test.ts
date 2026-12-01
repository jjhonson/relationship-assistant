import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord,type RelationshipRecord} from "./relationship-record";
import {projectDirectoryPerson} from "./network-directory-projection";
import {createGeoNamesLookup} from "./geonames-lookup";
import {defaultDirectoryFilters as defaults,directoryFacets,filterNetworkDirectory} from "./network-directory";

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
  it("does not guess when reference is absent or residence has contradictory latest evidence",()=>{
    expect(projectDirectoryPerson(a,today,()=>({kind:"unavailable"})).homeStatus).toBe("review");
    const p=person("p","Taylor Fictional",null);
    fact(p,"Location","Home city","Fixtureville, CO");fact(p,"Location","Home city","Sample City, CO");
    expect(projectDirectoryPerson(p,today,lookup).home).toBeNull();
  });
});

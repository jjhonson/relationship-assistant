import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord} from "./relationship-record";
import {projectDirectoryEntry} from "./network-directory-projection";
import {createGeoNamesLookup} from "./geonames-lookup";
import {defaultDirectoryFilters,filterNetworkDirectory,radiusDistanceLabel} from "./network-directory";
import {resolveDirectoryQuestion} from "./directory-network-query";
import {isDirectoryQuestionDraft} from "./directory-query-input";
import {groupNetworkMap} from "./network-map";
import {cityDistanceKm,parseNetworkRadiusQuery} from "./network-radius";

const today="2026-12-01",day="2026-10-01";
const lookup=createGeoNamesLookup({version:1,provider:"GeoNames",dataset:"cities500",license:"CC-BY-4.0",downloadedAt:"2026-11-29T00:00:00Z",records:[
  [1,"Denver","Denver","US","United States","USA","CO","Colorado","Colorado","Denver","Denver",39.74,-104.99,1000],
  [2,"Boulder","Boulder","US","United States","USA","CO","Colorado","Colorado","Boulder","Boulder",40.02,-105.27,1000],
  [3,"Boston","Boston","US","United States","USA","MA","Massachusetts","Massachusetts","Suffolk","Suffolk",42.36,-71.06,1000],
  [4,"Springfield","Springfield","US","United States","USA","MA","Massachusetts","Massachusetts","Example","Example",42.1,-72.58,1000],
  [6,"Denver","Denver","US","United States","USA","PA","Pennsylvania","Pennsylvania","Example","Example",40.23,-76.14,2000],
  [5,"Springfield","Springfield","US","United States","USA","IL","Illinois","Illinois","Example","Example",39.78,-89.65,1000],
]});
function fixture(id:string,city:string,title:string,label="Home city"){
  const p=createManualRelationshipRecord("Fictional "+id,undefined,undefined,new Date(day+"T12:00:00Z"));
  p.id=id;
  p.sources.push({id:"s",source:"manual",label:"Invented evidence",observedAt:day});
  if(city)p.durableFacts.push({id:"city",category:"Location",label,value:city,firstObservedAt:day,lastObservedAt:day,sourceIds:["s"]});
  if(title)p.durableFacts.push({id:"title",category:"Work",label:"Title",value:title,firstObservedAt:day,lastObservedAt:day,sourceIds:["s"]});
  return p;
}
const records=[fixture("a","Denver, CO","CFO"),fixture("b","Boulder, CO (Denver metropolitan area)","CEO"),fixture("c","Boston, MA","CFO"),fixture("d","Denver","CFO"),fixture("e","Denver, CO","CFO","Work city"),fixture("f","","CFO")];
const entries=records.map(p=>projectDirectoryEntry(p,today,lookup));
const people=entries.map(e=>e.person),points=entries.flatMap(e=>e.cityPoint?[e.cityPoint]:[]);
describe("local city-radius criteria",()=>{
  it("combines approximate radius with existing questions, preserves unknowns, and maps identical results",()=>{
    const before=JSON.stringify(records);
    const result=resolveDirectoryQuestion("Who do I know within 50 miles of Denver, CO?",records,today,lookup);
    if(result.state!=="applied"||result.criterion.kind!=="radius")throw new Error("Expected radius criterion");
    expect(result.criterion.matches.map(x=>x.id)).toEqual(["a","b"]);
    expect(result.criterion.matches[1].distance).toBeGreaterThan(20);
    expect(result.criterion.matches[1].distance).toBeLessThan(30);
    expect(result.criterion.unknownIds).toEqual(["d","e","f"]);
    expect(radiusDistanceLabel(result.criterion,"b")).toContain("city centers");
    const cfo=resolveDirectoryQuestion("Which CFOs do I know?",records,today,lookup);
    if(cfo.state!=="applied")throw new Error("Expected role criterion");
    const filtered=filterNetworkDirectory(people,defaultDirectoryFilters,[cfo.criterion,result.criterion]);
    expect(filtered.map(p=>p.id)).toEqual(["a"]);
    expect(groupNetworkMap(filtered,points).cities.flatMap(c=>c.people.map(p=>p.id))).toEqual(["a"]);
    expect(filterNetworkDirectory(people,defaultDirectoryFilters,[result.criterion]).map(p=>p.id)).toEqual(["a","b"]);
    expect(JSON.stringify(records)).toBe(before);
  });
  it("resolves common search centers independently of population and respects explicit qualifiers",()=>{
    for (const [text,city] of [
      ["Who do I know within 50 miles of Denver?", "Denver, CO"],
      ["Which of these are within 50 miles of DENVER", "Denver, CO"],
      ["Show me contacts in a 50-mile radius of Boston.", "Boston, MA"],
      ["Within 50 miles of Denver, PA", "Denver, PA"],
      ["Within 50 miles from Denver PA", "Denver, PA"],
    ]) {
      expect(resolveDirectoryQuestion(text,records,today,lookup)).toMatchObject({
        state:"applied",criterion:{label:"Within 50 mi of "+city, unknownIds:["d","e","f"]},
      });
    }
  });
  it("requires a qualified choice for other names, even a single fixture hit",()=>{
    const question = "Which of these are within 38 km of Springfield?";
    expect(resolveDirectoryQuestion(question,records,today,lookup)).toMatchObject({
      state:"choose-city",options:[{id:4,label:"Springfield, MA"},{id:5,label:"Springfield, IL"}],
    });
    expect(resolveDirectoryQuestion(question,records,today,lookup,5)).toMatchObject({
      state:"applied",criterion:{label:"Within 38 km of Springfield, IL"},
    });
    expect(resolveDirectoryQuestion(question,records,today,lookup,3)).toMatchObject({state:"unsupported"});
    expect(resolveDirectoryQuestion("Within 50 miles of Boulder",records,today,lookup)).toMatchObject({
      state:"choose-city",options:[{label:"Boulder, CO"}],
    });
  });
  it("does not infer user location and leaves unresolved or unsupported questions unchanged",()=>{
    for(const text of ["Who do I know within 50 miles of Missingville?","Who do I know within 50 miles of me?","Who do I know near Boston?","Which CFOs do I know within 50 miles of Denver, CO?","Within 0 miles of Denver, CO","Within 6000 miles of Denver, CO"])
      expect(resolveDirectoryQuestion(text,records,today,lookup),text).toMatchObject({state:"unsupported"});
    expect(resolveDirectoryQuestion("Within 50 miles of Denver, CO",records,today,()=>({kind:"unavailable"}))).toMatchObject({state:"unsupported"});
    expect(resolveDirectoryQuestion("Within 50 miles of Denver, CO",[],today,lookup)).toMatchObject({state:"applied",criterion:{kind:"radius",matches:[],unknownIds:[]}});
    expect(parseNetworkRadiusQuery("I met someone yesterday")).toBeNull();
  });
  it("supports incremental phrasing, kilometers and short radius queries",()=>{
    for(const text of ["Which of these are within 50 miles of Denver, CO?","How many of those people are in a 50-mile radius of Denver, CO?","Within 50 miles of Denver, CO"]){
      expect(isDirectoryQuestionDraft(text)).toBe(true);
      expect(parseNetworkRadiusQuery(text)).toEqual({destination:"Denver, CO",distance:50,unit:"mi"});
    }
    const near=resolveDirectoryQuestion("Within 30 km of Denver, CO",records,today,lookup);
    expect(near).toMatchObject({state:"applied",criterion:{kind:"radius",unit:"km",matches:[{id:"a"}]}});
    expect(parseNetworkRadiusQuery("Within 2.5 kilometers of Denver, CO")).toEqual({destination:"Denver, CO",distance:2.5,unit:"km"});
  });
  it("uses great-circle distance with validation and antimeridian handling",()=>{
    const a={id:1,latitude:0,longitude:179.9};
    expect(cityDistanceKm(a,a)).toBe(0);
    expect(cityDistanceKm(a,{id:2,latitude:0,longitude:-179.9})).toBeCloseTo(22.24,1);
    expect(cityDistanceKm(a,{id:3,latitude:91,longitude:0})).toBeNull();
    expect(cityDistanceKm({id:1,latitude:0,longitude:0},{id:2,latitude:0,longitude:180})).toBeCloseTo(20015.11,1);
  });
});

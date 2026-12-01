import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord} from "./relationship-record";
import {projectDirectoryEntry} from "./network-directory-projection";
import {defaultDirectoryFilters,filterNetworkDirectory,type DirectoryPerson} from "./network-directory";
import {groupNetworkMap,fitNetworkMap,clusterNetworkMap,zoomNetworkMap,panNetworkMap,screenMapPoint,mapPoint,type DirectoryMapCity} from "./network-map";
import type {CityLookup,GeoCity} from "./geonames-lookup";

const today="2026-11-30",day="2026-10-01";
const denver:GeoCity={id:1,city:"Denver",display:"Denver, CO",region:"Colorado",district:"Denver",country:"United States",countryCode:"US",latitude:39.74,longitude:-104.99};
const boulder:GeoCity={...denver,id:2,city:"Boulder",display:"Boulder, CO",district:"Boulder",latitude:40.02,longitude:-105.27};
const boston:GeoCity={...denver,id:3,city:"Boston",display:"Boston, MA",region:"Massachusetts",district:"Suffolk",latitude:42.36,longitude:-71.06};
const lookup:CityLookup=value=>{
  const matches=[denver,boulder,boston].filter(c=>c.display===value);
  if(value==="Denver")return {kind:"suggested",candidates:[denver],total:1,downloadedAt:day};
  return matches.length?{kind:"qualified",candidates:matches,total:matches.length,downloadedAt:day}:{kind:"no-match"};
};
function fixture(id:string,location:string,label="Home city"){
  const p=createManualRelationshipRecord("Fictional "+id,undefined,undefined,new Date(day+"T12:00:00Z"));p.id=id;
  p.sources.push({id:"s",source:"manual",label:"Fictional source",observedAt:day});
  p.durableFacts.push({id:"f",category:"Location",label,value:location,firstObservedAt:day,lastObservedAt:day,sourceIds:["s"]});
  return p;
}
function sample(){
  const records=[fixture("a","Denver, CO"),fixture("b","Denver, CO"),fixture("c","Boulder, CO"),fixture("d","Boston, MA"),fixture("e","Denver"),fixture("f","Boston, MA","Work city"),fixture("g","Boston, MA","Profile location")];
  const entries=records.map(r=>projectDirectoryEntry(r,today,lookup));
  return {entries,people:entries.map(e=>e.person),points:entries.flatMap(e=>e.cityPoint?[e.cityPoint]:[])};
}
describe("offline city-level network map",()=>{
  it("projects only qualified home cities as separate public coordinates",()=>{
    const {entries,people}=sample();
    expect(entries.map(e=>e.cityPoint?.id??null)).toEqual([1,1,2,3,null,null,null]);
    expect(JSON.stringify(people)).not.toContain("latitude");
    expect(JSON.stringify(entries[0].cityPoint)).not.toContain("Fictional");
    const conflict=fixture("conflict","Denver, CO");
    conflict.durableFacts.push({...conflict.durableFacts[0],id:"other",value:"Boston, MA"});
    expect(projectDirectoryEntry(conflict,today,lookup).cityPoint).toBeNull();
  });
  it("clusters nearby cities and multiple people, while preserving exact identities",()=>{
    const {people,points}=sample();
    const result=groupNetworkMap(people,points);
    expect(result.unmapped.map(p=>p.id)).toEqual(["e","f","g"]);
    expect(result.cities.find(c=>c.id===1)?.people.map(p=>p.id)).toEqual(["a","b"]);
    const view=fitNetworkMap(result.cities);
    const {clusters,offscreen}=clusterNetworkMap(result.cities,view,800);
    expect(offscreen).toBe(0);
    expect(clusters.map(c=>c.count).sort()).toEqual([1,3]);
    expect(clusters.flatMap(c=>c.cities.flatMap(city=>city.people.map(p=>p.id))).sort()).toEqual(["a","b","c","d"]);
    const colorado=result.cities.filter(c=>c.id!==3);
    const closeView=zoomNetworkMap(fitNetworkMap(colorado),0.25);
    expect(clusterNetworkMap(colorado,closeView,1000).clusters).toHaveLength(2);
  });
  it("uses the already-filtered directory result and does not lose unknown locations",()=>{
    const {people,points}=sample();
    const filtered=filterNetworkDirectory(people,{...defaultDirectoryFilters,query:"Denver"});
    const result=groupNetworkMap(filtered,points);
    expect(result.cities.flatMap(c=>c.people.map(p=>p.id))).toEqual(["a","b"]);
    expect(groupNetworkMap(people,[]).unmapped).toHaveLength(7);
    expect(groupNetworkMap([],points).cities).toEqual([]);
  });
  it("fits valid coordinates and bounds zoom and pan",()=>{
    const {people,points}=sample();
    const {cities}=groupNetworkMap(people,points);
    const fit=fitNetworkMap(cities);
    for(const city of cities){const p=screenMapPoint(city,fit);expect(p.x).toBeGreaterThanOrEqual(0);expect(p.x).toBeLessThanOrEqual(1000);expect(p.y).toBeGreaterThanOrEqual(0);expect(p.y).toBeLessThanOrEqual(500);}
    expect(zoomNetworkMap(fit,0.001).width).toBe(4);
    expect(zoomNetworkMap(fit,100)).toEqual({x:0,y:0,width:360});
    expect(panNetworkMap(fit,-1000,-1000).x).toBe(0);
    expect(mapPoint({id:1,latitude:91,longitude:1})).toBeNull();
  });
  it("shows a recorded city with a missing/invalid reference as unmapped rather than guessing",()=>{
    const {people}=sample();
    const point:DirectoryMapCity={id:1,latitude:NaN,longitude:0};
    const mapped=groupNetworkMap(people,[point]);
    expect(mapped.cities).toEqual([]);
    expect(mapped.unmapped).toHaveLength(people.length);
    const unresolved:DirectoryPerson={...people[0],homeStatus:"review"};
    expect(groupNetworkMap([unresolved],[{id:1,latitude:40,longitude:-105}]).unmapped).toHaveLength(1);
  });
});

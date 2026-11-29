import {describe,it,expect} from "vitest";
import {createGeoNamesLookup} from "./geonames-lookup";
function row(id:number,name:string,cc:string,country:string,c3:string,code:string,region:string,county:string,pop=1000){
  return [id,name,name,cc,country,c3,code,region,region,county,county,40,-75,pop];
}
const snapshot={version:1,provider:"GeoNames",dataset:"cities500",license:"CC-BY-4.0",downloadedAt:"2026-11-29T00:00:00Z",records:[
  row(1,"Fixtureville","US","United States","USA","NY","New York","Example County"),
  row(2,"Springfield","US","United States","USA","IL","Illinois","First County",100000),
  row(3,"Springfield","US","United States","USA","MA","Massachusetts","Second County",200000),
  row(4,"Springfield","CA","Canada","CAN","08","Ontario","Third County"),
  row(5,"London","GB","United Kingdom","GBR","ENG","England","Greater London"),
  row(6,"London","CA","Canada","CAN","08","Ontario","Middlesex"),
  row(7,"Examplecity","US","United States","USA","NY","New York","One County"),
  row(8,"Examplecity","US","United States","USA","NY","New York","Two County"),
]};
describe("local exact-name geography",()=>{
  const lookup=createGeoNamesLookup(snapshot);
  it("proposes but does not confirm a unique bare name",()=>{
    expect(lookup("Fixtureville")).toMatchObject({kind:"suggested",total:1,candidates:[{id:1,display:"Fixtureville, NY"}]});
    expect(lookup("Fixtureville, New York, USA")).toMatchObject({kind:"qualified",candidates:[{id:1,latitude:40,longitude:-75}]});
  });
  it("does not select the largest place or silently cross borders",()=>{
    expect(lookup("Springfield")).toMatchObject({kind:"ambiguous",total:3});
    expect(lookup("Springfield, USA")).toMatchObject({kind:"ambiguous",total:2});
    expect(lookup("Springfield, IL")).toMatchObject({kind:"qualified",candidates:[{id:2}]});
    expect(lookup("Springfield, ON, Canada")).toMatchObject({kind:"qualified",candidates:[{id:4}]});
    expect(lookup("Springfield, IL, Canada")).toEqual({kind:"no-match"});
    expect(lookup("Examplecity, NY")).toMatchObject({kind:"ambiguous",total:2});
  });
  it("supports named international regions without geocoding private addresses",()=>{
    expect(lookup("London, England")).toMatchObject({kind:"qualified",candidates:[{id:5}]});
    expect(lookup("London, Ontario")).toMatchObject({kind:"qualified",candidates:[{id:6}]});
    expect(lookup("123 Main Street, NY")).toEqual({kind:"unsupported"});
    expect(lookup("Lives in Fixtureville")).toEqual({kind:"unsupported"});
    expect(lookup("Not a recorded city")).toEqual({kind:"no-match"});
  });
  it("refuses malformed, duplicate or truncated production references",()=>{
    expect(()=>createGeoNamesLookup({...snapshot,records:[snapshot.records[0],snapshot.records[0]]})).toThrow();
    expect(()=>createGeoNamesLookup(snapshot,true)).toThrow();
    expect(()=>createGeoNamesLookup({...snapshot,records:[[1,"Bad"]]})).toThrow();
  });
});

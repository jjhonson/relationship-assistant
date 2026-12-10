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
  it.each<[string, number]>([
    ["Springfield, Massachusetts", 3], ["  springfield  ,  mA  ", 3],
    ["SPRINGFIELD,maSSAchusetts", 3], ["Fixtureville,  NeW   yOrK", 1],
    ["Fixtureville, New\tYork", 1], ["Fixtureville, New\u00a0York", 1],
  ])("resolves the state in %j to the same qualified city", (text, id) => {
    expect(lookup(text)).toMatchObject({kind:"qualified", total:1, candidates:[{id}]});
  });
  it("keeps line breaks and unrelated states out of a qualified match", () => {
    expect(lookup("Fixtureville, New\nYork")).toEqual({kind:"unsupported"});
    expect(lookup("Fixtureville, New Jersey")).toEqual({kind:"no-match"});
  });
  it("does not select the largest place or silently cross borders",()=>{
    expect(lookup("Springfield")).toMatchObject({kind:"ambiguous",total:3});
    expect(lookup("Springfield, USA")).toMatchObject({kind:"ambiguous",total:2});
    expect(lookup("Springfield, IL")).toMatchObject({kind:"qualified",candidates:[{id:2}]});
    expect(lookup("Springfield, ON, Canada")).toMatchObject({kind:"qualified",candidates:[{id:4}]});
    expect(lookup("Springfield, IL, Canada")).toEqual({kind:"no-match"});
    expect(lookup("Examplecity, NY")).toMatchObject({kind:"ambiguous",total:2});
  });
  it("uses the qualified core only with clearly supplementary geographic context", () => {
    for (const value of ["Fixtureville, NY (Fixtureville metropolitan area)",
      "Lives in Fixtureville, New York, USA, greater Fixtureville area",
      "Fixtureville, NY in the Fixtureville metro area", "Fixtureville, NY — North Park neighborhood"]) {
      expect(lookup(value), value).toMatchObject({ kind: "qualified", candidates: [{ id: 1 }] });
    }
    for (const value of ["Fixtureville (Fixtureville metro area)", "Examplecity, NY (Fixtureville metro area)",
      "Fixtureville, NY (London metropolitan area)", "Fixtureville, NY (office in London)",
      "Works in Fixtureville, NY (Fixtureville metro area)", "Fixtureville, NY, Canada (Fixtureville metro area)",
      "Springfield (Greater London)", "Fixtureville, NY or Springfield, IL"]) {
      expect(lookup(value).kind, value).not.toBe("qualified");
    }
  });
  it("supports named international regions without geocoding private addresses",()=>{
    expect(lookup("London, England")).toMatchObject({kind:"qualified",candidates:[{id:5}]});
    expect(lookup("London, Ontario")).toMatchObject({kind:"qualified",candidates:[{id:6}]});
    expect(lookup("123 Main Street, NY")).toEqual({kind:"unsupported"});
    expect(lookup("Lives in Fixtureville")).toMatchObject({kind:"suggested",total:1});
    expect(lookup("Used to live in Fixtureville").kind).not.toBe("suggested");
    expect(lookup("Not a recorded city")).toEqual({kind:"no-match"});
  });
  it("refuses malformed, duplicate or truncated production references",()=>{
    expect(()=>createGeoNamesLookup({...snapshot,records:[snapshot.records[0],snapshot.records[0]]})).toThrow();
    expect(()=>createGeoNamesLookup(snapshot,true)).toThrow();
    expect(()=>createGeoNamesLookup({...snapshot,records:[[1,"Bad"]]})).toThrow();
  });
});

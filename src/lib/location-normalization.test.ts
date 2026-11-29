import {describe,expect,it} from "vitest";
import {normalizePlace} from "./location-normalization";
import {normalizedContactValue} from "./contact-normalization";

describe("explicit city-level geographic qualification",()=>{
  it("standardizes equivalent stated US regions while preserving distinct places",()=>{
    expect(normalizePlace("Exampletown, New York")).toMatchObject({display:"Exampletown, NY",city:"Exampletown",region:"NY",country:"United States",resolution:"qualified"});
    expect(normalizedContactValue("Location","Exampletown, NY, USA").key).toBe(normalizedContactValue("Location","Exampletown, New York").key);
    expect(normalizedContactValue("Location","Exampletown, NY").key).not.toBe(normalizedContactValue("Location","Exampletown, CO").key);
  });
  it("handles explicitly qualified international geography without inferring an exact location",()=>{
    expect(normalizePlace("Toronto, Ontario, Canada")).toMatchObject({display:"Toronto, ON, Canada",country:"Canada",region:"ON"});
    expect(normalizePlace("Paris, France")).toMatchObject({country:"France",resolution:"country-only"});
    expect(normalizePlace("Examplecity, Region, France")).toMatchObject({country:"France",region:"Region",resolution:"qualified"});
    expect(normalizePlace("Examplecity, United States").resolution).toBe("country-only");
  });
  it("leaves ambiguous city-only and unsupported place strings unresolved",()=>{
    for(const value of ["Springfield","Exampletown, Georgia","Lives in Exampletown near the foothills.","123 Main Street, NY","Exampletown, XX"]){
      expect(normalizePlace(value)).toMatchObject({display:value,resolution:"unresolved"});
    }
    expect(normalizePlace("Exampletown, Georgia, United States")).toMatchObject({region:"GA",country:"United States"});
    expect(normalizedContactValue("Location","Exampletown.").value).toBe("Exampletown");
  });
});

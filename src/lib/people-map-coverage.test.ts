import { describe, expect, it } from "vitest";
import { peopleMapRecords } from "../../fixtures/people-map";
import reference from "../../fixtures/release-cities.json";
import { applyContactAssertion } from "./contact-assertions";
import { createGeoNamesLookup } from "./geonames-lookup";
import { projectDirectoryEntry } from "./network-directory-projection";
import { relationshipContactFields } from "./relationship-overview";
import { resolveNetworkRadiusQuery } from "./network-radius";
import { defaultDirectoryFilters, filterNetworkDirectory } from "./network-directory";

const today = "2026-12-09";
const lookup = createGeoNamesLookup(reference);
const project = (record: ReturnType<typeof peopleMapRecords>[number]) => projectDirectoryEntry(record, today, lookup);
describe("People coverage from dated fictional observations", () => {
  it("classifies all 13 records without writing, and preserves confirmed-only radius coverage", () => {
    const records = peopleMapRecords();
    const before = structuredClone(records);
    const entries = records.map(project);
    expect(entries.map(({person, cityPoint}) => [person.homeStatus, cityPoint?.id, person.homeReason])).toEqual([
      ["recorded",1,undefined], ["possible",6,"unqualified"], ["recorded",7,undefined],
      ["recorded",5,undefined], ["recorded",4,undefined], ["review",undefined,"ambiguous"],
      ["recorded",2,undefined], ["review",undefined,"no-match"], ["recorded",8,undefined],
      ["review",undefined,"conflict"], ["unknown",undefined,"unknown"], ["review",undefined,"meaning"],
      ["unknown",undefined,"unknown"],
    ]);
    const people = entries.map(entry => entry.person);
    expect(filterNetworkDirectory(people, {...defaultDirectoryFilters, location:"possible"})).toEqual([people[1]]);
    expect(filterNetworkDirectory(people, {...defaultDirectoryFilters, location:"city:6"})).toEqual([]);
    const radius = resolveNetworkRadiusQuery("Who do I know within 50 miles of Reykjavik, Iceland?", records, today, lookup);
    expect(radius).toMatchObject({state:"applied", criterion:{matches:[], unknownIds:expect.arrayContaining([people[1].id])}});
    expect(records).toEqual(before);
  });
  it("requires the exact same dated home source for regional corroboration", () => {
    const ira = peopleMapRecords()[3];
    const state = ira.durableFacts[1];
    for (const label of ["Office state","Profile region","Nationality","Former home state"]) {
      state.label = label;
      expect(project(ira).person.homeReason).toBe("ambiguous");
    }
    state.label = "Home country"; state.value = "Illinois";
    expect(project(ira).cityPoint).toBeNull();
    state.label = "Home state"; state.value = "Illinois";
    ira.sources.push({...ira.sources.at(-1)!, id:"another-conversation"});
    state.sourceIds = ["another-conversation"];
    expect(project(ira).person.homeReason).toBe("ambiguous");
  });
  it("keeps raw wording, source dates and previous observations through a person-scoped correction", () => {
    const records = peopleMapRecords();
    const home = relationshipContactFields(records[2], today, lookup).find(f => f.label === "Location");
    expect(home?.primary?.observations[0]).toMatchObject({observedAt:"2026-11-01",
      originalValue:"She currently lives in Montreal QC."});
    const lane = records[9];
    const corrected = applyContactAssertion(lane, "Home location: Boston, MA",
      "22222222-2222-4222-8222-222222222222", new Date(today+"T18:00:00Z")).record;
    expect(project(corrected).person.home?.id).toBe(3);
    expect(corrected.durableFacts).toEqual(lane.durableFacts);
    expect(corrected.sources).toEqual(expect.arrayContaining(lane.sources));
  });
  it("joins equivalent same-day city spellings and keeps incompatible home qualifiers unresolved", () => {
    const [mara,,,ira] = peopleMapRecords();
    const fact = mara.durableFacts[0];
    mara.durableFacts.push({...fact, id:"bare", value:"Lives in Denver"});
    expect(project(mara).person.home?.id).toBe(1);
    const home = relationshipContactFields(mara, today, lookup).find(f => f.label === "Location");
    expect(home?.primary?.observations[0].originalValues).toEqual(expect.arrayContaining(["Denver, CO", "Lives in Denver"]));
    const state = ira.durableFacts[1];
    ira.durableFacts.push({...state, id:"different-state", value:"Massachusetts"});
    expect(project(ira).person.homeReason).toBe("conflict");
    ira.durableFacts = [state];
    expect(project(ira).person.homeReason).toBe("missing-city");
    const uncertain = peopleMapRecords()[1];
    uncertain.sources.at(-1)!.uncertainInteractionDate = true;
    expect(project(uncertain).person.homeReason).toBe("uncertain");
    expect(lookup("Lives in Denver, U.S.A.")).toMatchObject({kind:"qualified", candidates:[{id:1}]});
  });
  it("keeps absent reference, unsupported wording and weak bare-city evidence separate", () => {
    const record = peopleMapRecords()[1];
    expect(projectDirectoryEntry(record, today, () => ({kind:"unavailable"})).person.homeReason).toBe("unavailable");
    const fact = record.durableFacts[0];
    fact.value = "Near Reykjavík / elsewhere";
    expect(project(record).person.homeReason).toBe("unsupported");
    fact.label = "City"; fact.value = "Reykjavík";
    record.sources.at(-1)!.source = "transcript";
    expect(project(record).person.homeReason).toBe("unqualified");
    expect(project(record).cityPoint).toBeNull();
  });
});

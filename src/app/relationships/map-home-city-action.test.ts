import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { peopleMapRecords } from "../../../fixtures/people-map";
import reference from "../../../fixtures/release-cities.json";
import { createGeoNamesLookup } from "@/lib/geonames-lookup";
import { localCityLookup } from "@/lib/geonames-local";
import { directorySnapshot, saveRelationship } from "@/lib/relationship-store";
import { relationshipMemoryVersion } from "@/lib/relationship-memory-version";
import { projectDirectoryEntry } from "@/lib/network-directory-projection";
import { resolveNetworkRadiusQuery } from "@/lib/network-radius";
import { radiusCoverage } from "@/lib/radius-coverage";
import { confirmMapHomeCity } from "./map-home-city-action";

vi.mock("next/cache", () => ({revalidatePath:vi.fn()}));
vi.mock("@/lib/geonames-local", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/geonames-local")>(), localCityLookup:vi.fn(),
}));
const lookup = createGeoNamesLookup(reference);
const today = "2099-01-01";
const cwd = process.cwd();
let temp:string;
beforeEach(async () => {
  temp = await mkdtemp(path.join(tmpdir(),"map-home-city-"));
  process.chdir(temp);
  vi.stubEnv("NODE_ENV","development");
  vi.mocked(localCityLookup).mockImplementation(lookup);
});
afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(temp,{recursive:true,force:true});
});
async function seed(index:number) {
  const record = peopleMapRecords()[index];
  await saveRelationship(record);
  return {record,target:{id:record.id,label:record.personLabel,version:relationshipMemoryVersion(record)}};
}

describe("inline map home confirmation", () => {
  it.each(["Boston, Massachusetts", "  bOsToN  ,  mA  "])("saves %j after a preview lookup miss", async text => {
    const {record,target} = await seed(12);
    vi.stubEnv("RA_DATASET_MODE","fictional");
    vi.stubEnv("RA_STORAGE_BACKEND","json");
    vi.stubEnv("RA_RELEASE_PREVIEW","fictional");
    const missing = await confirmMapHomeCity(target,"Cambridge, Massachusetts",randomUUID());
    expect(missing).toMatchObject({state:"error",message:expect.stringContaining("limited city list")});
    expect((await directorySnapshot()).relationships).toEqual([record]);

    expect(await confirmMapHomeCity(target,text,randomUUID())).toMatchObject({state:"saved"});
    const [saved] = (await directorySnapshot()).relationships;
    expect(saved.sources.slice(0,-1)).toEqual(record.sources);
    expect(saved.sources.at(-1)?.contactAssertion).toMatchObject({field:"Location",value:"Boston, MA"});
    expect(projectDirectoryEntry(saved,today,lookup).person.home?.id).toBe(3);
  });
  it("only attributes a miss to the small city list when using the preview reference", async () => {
    const {target} = await seed(12);
    vi.stubEnv("RA_RELEASE_PREVIEW",undefined);
    const missing = await confirmMapHomeCity(target,"Cambridge, Massachusetts",randomUUID());
    expect(missing).toMatchObject({state:"error",message:"No matching city found. Try the city with its region or country."});
  });
  it("keeps choices read-only and appends the selected city once, preserving earlier evidence and other people", async () => {
    const {record,target} = await seed(9);
    const other = await seed(12);
    const id = randomUUID();
    const before = await directorySnapshot();
    expect(await confirmMapHomeCity(target,"Springfield",id)).toMatchObject({state:"choose",choices:[{id:4},{id:5}]});
    expect(await confirmMapHomeCity(target,"Springfield",id,7)).toMatchObject({state:"error"});
    expect(await confirmMapHomeCity(target,"Absent Hamlet",id)).toMatchObject({state:"error"});
    expect(await directorySnapshot()).toEqual(before);
    expect(await confirmMapHomeCity(target,"Springfield",id,5)).toMatchObject({state:"saved"});
    expect(await confirmMapHomeCity(target,"Springfield",id,5)).toMatchObject({state:"saved"});
    const after = await directorySnapshot();
    const person = after.relationships.find(item => item.id===record.id)!;
    expect(person.sources.slice(0,-1)).toEqual(record.sources);
    expect(person.durableFacts).toEqual(record.durableFacts);
    expect(person.sources.at(-1)?.contactAssertion).toMatchObject({field:"Location",value:"Springfield, IL"});
    expect(projectDirectoryEntry(person,today,lookup).person.home?.id).toBe(5);
    expect(after.relationships.find(item=>item.id===other.target.id)).toEqual(other.record);
    expect(await confirmMapHomeCity(target,"Boston, MA",randomUUID())).toMatchObject({state:"stale"});
    expect(await confirmMapHomeCity(other.target,"Springfield",id,5)).toMatchObject({state:"error"});
    expect(await directorySnapshot()).toEqual(after);
  });
  it("requires confirmation for a bare city and updates existing radius membership from the saved home", async () => {
    const {record,target} = await seed(1);
    const result = resolveNetworkRadiusQuery("Within 10 km of Reykjavik, Iceland",[record],today,lookup);
    if (result?.state !== "applied" || result.criterion.kind !== "radius") throw Error("Expected radius");
    expect(result.criterion.unknownIds).toEqual([record.id]);
    expect(await confirmMapHomeCity(target,"Reykjavík",randomUUID())).toMatchObject({state:"choose",choices:[{id:6}]});
    expect(await confirmMapHomeCity(target,"Reykjavík",randomUUID(),6)).toMatchObject({state:"saved"});
    const [saved] = (await directorySnapshot()).relationships;
    const {person,cityPoint} = projectDirectoryEntry(saved,today,lookup);
    expect(radiusCoverage(result.criterion,[person],[cityPoint!])).toEqual({matches:[{id:record.id,distance:0}],unknownIds:[]});
  });
  it("fails closed with an unavailable reference or cities without uniquely persistable wording", async () => {
    const {target} = await seed(12);
    const before = await directorySnapshot();
    const row = reference.records[0];
    vi.mocked(localCityLookup).mockImplementation(createGeoNamesLookup({...reference,records:[row,[99,...row.slice(1)]]}));
    expect(await confirmMapHomeCity(target,"Denver",randomUUID(),99)).toMatchObject({state:"error"});
    vi.mocked(localCityLookup).mockReturnValue({kind:"unavailable"});
    expect(await confirmMapHomeCity(target,"Denver, CO",randomUUID())).toMatchObject({state:"error"});
    expect(await directorySnapshot()).toEqual(before);
  });
});

import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { releasePreviewRecords } from "../../fixtures/release-preview";
import { validateRecordCollections } from "../../scripts/store-collections.mjs";
import { inspectSavedEvidence } from "./attention-evidence";
import { relationshipPortrait, relationshipMemory, relationshipContactFields, undatedSourceWording } from "./relationship-overview";
import { interpretRelationshipEntry } from "./relationship-entry";
import { findNetworkMemories } from "./network-memory-lookup";
import { getRelationship } from "./relationship-store";

const today = "2026-12-06";
describe("curated portrait and v1 evidence", () => {
  it("gives family and enduring expertise space, groups one hobby and keeps the supporting history intact", () => {
    const record = releasePreviewRecords()[3];
    const before = structuredClone(record);
    const groups = relationshipPortrait(record,today);
    const items = groups.flatMap(g=>g.items);
    expect(items.length).toBeLessThanOrEqual(8);
    expect(groups.map(g=>g.label).indexOf("Family & life")).toBeLessThan(groups.map(g=>g.label).indexOf("Interests & activities"));
    expect(items).toEqual(expect.arrayContaining([
      expect.objectContaining({label:"Family care"}),expect.objectContaining({value:"Specializes in textile conservation",contextSourceIds:expect.any(Array)}),
    ]));
    const golf = groups.find(g=>g.label==="Interests & activities")?.items.filter(i=>i.label==="Golf");
    expect(golf).toHaveLength(1);
    expect(golf![0].value).toBe("Plays golf every Sunday");
    expect(golf![0].related?.[0].sourceId).toBeTruthy();
    expect(relationshipMemory(record,today).filter(r=>r.label.startsWith("Golf"))).toHaveLength(4);
    expect(items.map(r=>r.value)).not.toContain("February 2017 – May 2019 · Cedar Bay, OR");
    const fragment = record.durableFacts.find(f=>f.label==="Employment history")!;
    expect(inspectSavedEvidence(record,fragment.sourceIds[0],"fact:"+fragment.id)?.claim?.value).toContain("Cedar Bay");
    expect(groups.find(g=>g.label==="Earlier chapters")?.items.map(i=>i.value)).toContain("Completed the print exchange");
    expect(groups.find(g=>g.label==="Looking ahead")?.items.map(i=>i.value)).not.toContain("Completed the print exchange");
    expect(record).toEqual(before);
  });

  it("preserves formatting variants of a scoped title and keeps different responsibilities distinct", () => {
    const person = releasePreviewRecords()[4];
    const source = person.sources[0];
    for (const [i,value] of ["Sr. VP, Retail Operations","Senior Vice President of Retail Operations","Senior Vice President of Operations"].entries()) {
      person.durableFacts.push({id:"scope-"+i,category:"Work",label:"Title",value,
        firstObservedAt:source.observedAt,lastObservedAt:source.observedAt,sourceIds:[source.id]});
    }
    const title=relationshipContactFields(person,today).find(field=>field.label==="Title")!;
    expect(title.primary).toBeNull();
    expect(title.values).toHaveLength(2);
    expect(title.values.find(row=>row.value.includes("Retail"))?.factIds).toHaveLength(2);
    expect(title.values.find(row=>!row.value.includes("Retail"))?.factIds).toHaveLength(1);
    expect(inspectSavedEvidence(person,source.id)?.details.filter(d=>d.label==="Title")).toHaveLength(3);
  });

  it("reads an archived fictional v1 document through the normal store and qualifies changed wording", async () => {
    const archive = await readFile("fixtures/recovery/integrated-108-v1.json");
    const {decryptSnapshot} = await import(pathToFileURL(resolve("scripts/recovery-crypto.mjs")).href);
    const {document} = decryptSnapshot(archive,"synthetic-ci-only-not-a-user-recovery-passphrase");
    const person = document.relationships[0];
    const previous = person.durableFacts.find((fact:{label:string})=>fact.label==="Interest");
    previous.lastObservedAt = "2026-11-25";
    previous.value = "Practices distance running";
    validateRecordCollections(document);
    const directory = await mkdtemp(join(tmpdir(),"fictional-v1-portrait-"));
    try {
      await mkdir(join(directory,".data"));
      const path = join(directory,".data/relationships.json");
      const bytes = JSON.stringify(document);
      await writeFile(path,bytes);
      vi.stubEnv("RA_STORAGE_BACKEND","json");
      vi.stubEnv("RA_DATASET_MODE","fictional");
      vi.spyOn(process,"cwd").mockReturnValue(directory);
      const record = (await getRelationship(person.id))!;
      const row = relationshipMemory(record,today).find(r=>r.id==="fact:"+previous.id)!;
      expect(row).toMatchObject({date:previous.lastObservedAt,value:previous.value,contextSourceIds:previous.sourceIds});
      expect(row.sourceId).toBeUndefined();
      expect(inspectSavedEvidence(record,previous.sourceIds[0],row.id)?.claim).toBeUndefined();
      const answer = await interpretRelationshipEntry({record,today,text:"What are their interests?",offlinePreview:true},{apiKey:""});
      expect(answer).toMatchObject({state:"answer",note:undatedSourceWording,evidence:[expect.objectContaining({value:previous.value,sources:[]})]});
      expect(findNetworkMemories({kind:"interest",topic:"running",leadership:false},[record],today)).toEqual([]);
      expect(await readFile(path,"utf8")).toBe(bytes);
    } finally {
      vi.restoreAllMocks();
      vi.unstubAllEnvs();
      await rm(directory,{recursive:true,force:true});
    }
  });
});

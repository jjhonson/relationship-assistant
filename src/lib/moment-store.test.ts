import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createManualRelationshipRecord } from "./relationship-record";
import {
  getPersonalMoment,
  listPersonalMoments,
  listRelationships,
  saveNewCapture,
  savePersonalMoment,
  reviseMomentWording, momentWordingVersion,
  setPersonalMomentConsideration,
} from "./relationship-store";

describe("private local personal moment persistence", () => {
  const originalCwd = process.cwd();
  let testDir: string;

  beforeEach(async () => {
    testDir = await mkdtemp(path.join(tmpdir(), "ra-moments-"));
    process.chdir(testDir);
  });

  afterEach(async () => {
    process.chdir(originalCwd);
    await rm(testDir, { recursive: true, force: true });
  });

  it("reads an older relationship database with no moments and adds a new moment without altering people", async () => {
    const existing = createManualRelationshipRecord("Fictional neighbor Tom");
    const folder = path.join(testDir, ".data");
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "relationships.json"), JSON.stringify({
      version: 1, relationships: [existing], captures: [],
    }));
    expect(await listPersonalMoments()).toEqual([]);

    const moment = await savePersonalMoment({
      description: "Found a guitar exercise",
      reflection: "It explains a useful change between chords.",
      consideration: "consider-people",
    });
    expect((await getPersonalMoment(moment.id))?.reflection).toContain("between chords");

    const persisted = JSON.parse(await readFile(path.join(folder, "relationships.json"), "utf8"));
    expect(persisted.version).toBe(1);
    expect(persisted.relationships).toEqual([existing]);
    expect(persisted.captures).toEqual([]);
    expect(persisted.moments).toHaveLength(1);
    expect(persisted.moments[0].id).toBe(moment.id);
    expect((await stat(path.join(folder, "relationships.json"))).mode & 0o777).toBe(0o600);
    expect((await listRelationships()).map((p) => p.id)).toEqual([existing.id]);
  });

  it("allows private moments to become eligible and then private again without data loss", async () => {
    const moment = await savePersonalMoment({
      description: "A critical idea from a fictional book",
      reflection: "I disagree with the conclusion, but it raised a useful question.",
    });
    expect(moment.consideration).toBe("private");
    await setPersonalMomentConsideration(moment.id, "consider-people");
    expect((await getPersonalMoment(moment.id))?.consideration).toBe("consider-people");
    await setPersonalMomentConsideration(moment.id, "private");
    expect((await getPersonalMoment(moment.id))).toMatchObject({
      consideration: "private",
      description: moment.description,
      reflection: moment.reflection,
    });
    await expect(setPersonalMomentConsideration("nonexistent", "private")).rejects.toThrow("not found");
  });

  it("preserves existing moments when saving a separate person-specific note", async () => {
    const moment = await savePersonalMoment({ description: "A private personal idea" });
    const capture = await saveNewCapture("Met fictional Alex at a neighborhood event.");
    const stored = JSON.parse(await readFile(path.join(testDir, ".data/relationships.json"), "utf8"));
    expect(stored.moments).toHaveLength(1);
    expect(stored.moments[0].id).toBe(moment.id);
    expect(stored.captures[0].id).toBe(capture.id);
  });

  it("preserves declared purpose, stable links and original retry after editing a private record", async () => {
    const input = {description:"I prefer a short note before meeting.", declaration:"preference" as const, requestId:crypto.randomUUID()};
    const moment = await savePersonalMoment(input);
    const version = momentWordingVersion(moment);
    const edited = "I prefer a call on Friday afternoons.";
    await reviseMomentWording(moment.id,version,edited);
    const replay = await savePersonalMoment(input);
    expect(replay).toMatchObject({id:moment.id,createdAt:moment.createdAt,description:edited,consideration:"private",replayed:true});
    expect((await readFile(path.join(testDir,".data/relationships.json"),"utf8"))).not.toContain(input.description);
    expect(await listPersonalMoments()).toHaveLength(1);
    await expect(reviseMomentWording(moment.id,version,"I prefer an afternoon walk.")).rejects.toThrow("changed");
    await expect(savePersonalMoment({...input,declaration:"objective"})).rejects.toThrow();
    await expect(savePersonalMoment({...input,description:edited})).rejects.toThrow();
    await expect(reviseMomentWording(moment.id,momentWordingVersion(replay),"Alice: Good morning.")).rejects.toThrow();
  });

  it("rechecks sharing eligibility when an older tab revises a moment", async () => {
    const moment = await savePersonalMoment({description:"I plan to visit the arboretum."});
    const version = momentWordingVersion(moment);
    await setPersonalMomentConsideration(moment.id,"consider-people");
    await expect(reviseMomentWording(moment.id,version,"I plan to visit the park.")).rejects.toThrow();
    const current = await getPersonalMoment(moment.id);
    await reviseMomentWording(moment.id,momentWordingVersion(current!), "I plan to visit the park.");
    expect(await getPersonalMoment(moment.id)).toMatchObject({id:moment.id,consideration:"consider-people"});
  });

  it.each([
    { relationships: [{...createManualRelationshipRecord("Fictional"), durableFacts:null}] },
    { roleAcceptances:[{requests:{}, matches:[]}] },
    { captures: [{people:{}}] },
    { captures: null }, { roleAcceptances: {} }, { raDatasetPurpose: "personal" },
    { relationships: [{ ...createManualRelationshipRecord("Fictional"), identities: "broken" }] },
  ])("refuses to read or update a malformed or foreign local dataset", async (overrides) => {
    const folder = path.join(testDir, ".data");
    await mkdir(folder);
    const raw = JSON.stringify({ version: 1, relationships: [], ...overrides });
    const file = path.join(folder, "relationships.json");
    await writeFile(file, raw);
    await expect(listRelationships()).rejects.toThrow();
    await expect(savePersonalMoment({ description: "Fictional change" })).rejects.toThrow();
    expect(await readFile(file, "utf8")).toBe(raw);
  });

  it("does not overwrite a corrupted moments field with an empty list", async () => {
    const folder = path.join(testDir, ".data");
    await mkdir(folder, { recursive: true });
    await writeFile(path.join(folder, "relationships.json"),
      JSON.stringify({ version: 1, relationships: [], captures: [], moments: "corrupted" }));
    await expect(listPersonalMoments()).rejects.toThrow("Unsupported personal moments store format");
    await expect(savePersonalMoment({ description: "Should not be saved" }))
      .rejects.toThrow("Unsupported personal moments store format");
    const unchanged = JSON.parse(await readFile(path.join(folder, "relationships.json"), "utf8"));
    expect(unchanged.moments).toBe("corrupted");
  });
});

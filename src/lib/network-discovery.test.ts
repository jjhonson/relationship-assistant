import { describe, expect, it, vi } from "vitest";
import { releasePreviewRecords } from "../../fixtures/release-preview";
import { networkDiscovery } from "./network-discovery";
import { createGeoNamesLookup } from "./geonames-lookup";
import cities from "../../fixtures/release-cities.json";
import { dialogueInputLabel } from "./dialogue-input-label";
import { handleDialogueTurn } from "./dialogue-turn";
import type { DialogueContext } from "./dialogue-intents";

const lookup = createGeoNamesLookup(cities);
const today = "2026-12-06";
const initial: DialogueContext = {awaiting:"Find someone in my network"};
describe("network discovery in working dialogue", () => {
  it("refines all matches using dated title and qualified home evidence", () => {
    const people = releasePreviewRecords();
    const before = JSON.stringify(people);
    const find = (text:string, context?:DialogueContext) => networkDiscovery(text,people,today,context,lookup)!;
    for (const text of ["Any CFOs?","Are there any chief financial officers?", "Find CFOs"]) {
      expect(find(text).evidence.map(r=>r.label)).toEqual(["Rowan Vale","Avery Lake"]);
    }
    expect(find("CFO",initial).evidence).toHaveLength(2);
    expect(find("Rowan",initial).evidence.map(p=>p.label)).toEqual(["Rowan Vale"]);
    const roles = find("Any CFOs?",initial);
    expect(roles.evidence[1].status).toMatch(/former/);
    for (const phrase of ["Which of those live near Denver?", "Any of those live near Denver?",
      "Do any of them live near Denver?", "Are any of those near Denver?", "Which ones live near Denver?",
      "Any of them within 50 miles of Denver?"]) {
      const near = find(phrase,roles.dialogue);
      expect(near.evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
      expect("note" in near && near.note).toMatch(/50 mi.*Denver.*1 matching profiles lack/);
      expect(near.dialogue.search?.query).toBe(roles.dialogue.search?.query);
    }
    const current = find("Only current roles",roles.dialogue);
    const refined = find("Any of those live near Denver?",current.dialogue);
    expect(refined.dialogue.search).toMatchObject({currentOnly:true,query:roles.dialogue.search?.query});
    expect(refined.evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
    expect(find("Only current roles",roles.dialogue).evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
    expect(find("Any CFOs near Springfield?",initial).message).toMatch(/Which city/);
    expect(find("Any CFOs with acquisition integration experience near Denver?",initial).evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
    expect(find("Any CTOs with acquisition integration experience?",initial).evidence).toEqual([]);
    expect(find("Who led acquisition integration?",initial).evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
    expect(find("Only leaders",roles.dialogue).message).toMatch(/needs evidence/);
    expect(JSON.stringify(people)).toBe(before);
    expect(dialogueInputLabel("Any CFOs?",{pasted:true})).toBe("Any CFOs?");
  });
  it("requires every integration qualifier and excludes uncertain dates", () => {
    const people = releasePreviewRecords();
    const find = (text:string) => networkDiscovery(text,people,today,initial,lookup)!;
    expect(find("Who has healthcare acquisition integration experience?").evidence).toEqual([]);
    expect(find("Who has worked on acquisition integration near Denver?").evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
    expect(find("Find someone who managed acquisition integration").evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
    for (const source of people[0].sources) source.uncertainInteractionDate = true;
    expect(find("Who has acquisition integration experience?").evidence.map(r=>r.label)).toEqual(["Avery Lake"]);
  });
  it("grounds interests and project experience in their own subject and source", () => {
    const people = releasePreviewRecords();
    expect(networkDiscovery("Who enjoys oral history?",people,today,initial,lookup)?.evidence.map(r=>r.label)).toEqual(["Rowan Vale"]);
    expect(networkDiscovery("Who has experience with finance?",people,today,initial,lookup)?.evidence).toEqual([]);
    expect(networkDiscovery("Who has worked on acquisition integration?",people,today,initial,lookup)?.evidence).toHaveLength(2);
    expect(networkDiscovery("Who likes skiing?",people,today,initial,lookup)?.message).toMatch(/No supported matches/);
  });
  it("keeps an active search read-only even for a role update or pasted correspondence", async () => {
    const startingWrite = vi.fn();
    for (const text of ["I just accepted the job offer.", "Ari: Hello\nMorgan: Private correspondence", "Add Willow Fixture"]) {
      const result = await handleDialogueTurn({text,submissionId:"fixture",dialogue:initial},releasePreviewRecords(),today,startingWrite);
      expect(result?.state).toBe("answer");
    }
    expect(startingWrite).not.toHaveBeenCalled();
  });
  it("asks for a choice when first names collide", async () => {
    const people = releasePreviewRecords();
    people[1].personLabel="Rowan Reed";
    const result = await handleDialogueTurn({text:"Rowan",submissionId:"fixture",dialogue:{awaiting:"Prepare for a conversation"}},people,today,vi.fn());
    expect(result?.message).toMatch(/Rowan Vale or Rowan Reed/);
  });
});

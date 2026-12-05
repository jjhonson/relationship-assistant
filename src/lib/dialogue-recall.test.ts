import { describe, expect, it } from "vitest";
import { releasePreviewRecords } from "../../fixtures/release-preview";
import { integrationMatches, prepareConversation } from "./dialogue-recall";
import { dialogueInputLabel } from "./dialogue-input-label";
import { summarizeEvidenceAnswer, type AnswerEvidence } from "./relationship-entry";

const today = "2026-12-04";
describe("conversation results", () => {
  const people = releasePreviewRecords();
  it("prepares from the latest contact and outstanding promises, including a reopened promise", () => {
    const result = prepareConversation(people[0], [], today);
    expect(result.message).toContain("Nov 15, 2026");
    expect(result.message).toContain("book the studio and send the field guide");
    expect(result.message).not.toMatch(/budget|interview notes|return the recorder/i);
    expect(result.message).toContain("recording workshop");
    expect(result.evidence.every(item => item.sources.length)).toBe(true);
  });
  it("keeps earlier circumstances dated and gives a candid sparse answer", () => {
    const rich = people[0];
    const older = {...rich, openLoops:[], durableFacts:rich.durableFacts.filter(f => f.label === "Child")};
    const prep = prepareConversation(older, [], today);
    expect(prep.message).toMatch(/Nov 2, 2026.*Robin was in grade school at the time/);
    const kit = people.find(person => person.personLabel === "Kit Finch")!;
    expect(prepareConversation(kit, [], today)).toMatchObject({message:expect.stringContaining("don’t have a specific topic"),evidence:[]});
  });
  it("uses the actual number of matches for a narrowed result", () => {
    expect(integrationMatches(people,today,false)).toMatchObject({peopleResult:true,message:expect.stringContaining("2 people match")});
    expect(integrationMatches(people,today,true)).toMatchObject({message:expect.stringContaining("One person matches"),evidence:[{label:"Rowan Vale"}]});
  });
  it("qualifies conflicting and older spouse observations", () => {
    const row: AnswerEvidence = {id:"one",label:"Spouse",value:"Ellis",observedAt:"2026-11-11",sources:[]};
    expect(summarizeEvidenceAnswer("Who is their spouse?",[row],today)).toEqual({message:"Ellis."});
    expect(summarizeEvidenceAnswer("Who is their spouse?",[{...row,observedAt:"2018-04-11"}],today).note).toContain("2018");
    expect(summarizeEvidenceAnswer("Who is their spouse?",[row,{...row,value:"June"}],today).message).toContain("can’t tell which is current");
  });
  it("retains labels for uncertain material and guards against mixed requests", () => {
    for (const text of ["Unattributed text", "What is their spouse’s name? Here is a private letter.", "She wrote: Where did we meet?"]) {
      expect(dialogueInputLabel(text,{pasted:true,personQuestion:true})).toBe("Pasted material submitted");
    }
    expect(dialogueInputLabel("From: Fictional sender\nSubject: Workshop\nWho is their spouse?",{pasted:true})).toBe("Pasted material submitted");
    expect(dialogueInputLabel("Who has their private letter?", {pasted:true})).toBe("Pasted material submitted");
    expect(dialogueInputLabel("Who is their spouse?",{privateNote:true})).toBe("Private moment submitted");
    expect(dialogueInputLabel("Only leaders",{file:true})).toBe("Text file submitted");
  });
});

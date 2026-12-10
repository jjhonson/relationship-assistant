import { describe, expect, it } from "vitest";
import { releasePreviewRecords } from "../../fixtures/release-preview";
import { relationshipMemory, relationshipPortrait, relationshipContactFields } from "./relationship-overview";
import { conversationTakeaways } from "./conversation-takeaways";
import { editedAttachment } from "./attachment-draft";
import { localContactProposal } from "./contact-edit-review";
import { inspectSavedEvidence } from "./attention-evidence";
import { prepareConversation } from "./dialogue-recall";
import type { RelationshipRecord } from "./relationship-record";

const today = "2026-12-06";
function scenario() {
  const [person] = releasePreviewRecords();
  const source = {id:"pasted:fictional-trip", observedAt:"2026-11-20", source:"manual" as const, label:"November conversation"};
  person.sources.push(source);
  person.activeThreads.push({id:"trip", topic:"Cabin trip", state:"Planning a cabin trip for 2026-12-01",
    whyItMatters:"",nextChangeSignal:"",sourceIds:[source.id],lastObservedAt:source.observedAt});
  person.openLoops.push({commitment:"Share the cabin map",owner:person.personLabel,status:"Open",sourceIds:[source.id]});
  return {person, source};
}
describe("shared relationship understanding", () => {
  it("reviews one scoped offline edit and keeps compound or reported statements out of the write path", () => {
    expect(localContactProposal("She now works at Copper Studio.","Rowan Vale")?.confirmationText).toBe("Company: Copper Studio");
    expect(localContactProposal("Rowan Vale lives in Boulder, CO.","Rowan Vale")?.confirmationText).toBe("Home location: Boulder, CO");
    for (const text of ["Avery Lake lives in Denver.","She works at Copper Studio and manages finance.",
      "She may live in Denver.","He said she works at Copper Studio."]) expect(localContactProposal(text,"Rowan Vale")).toBeNull();
  });
  it("removes imported text while retaining edits before and after it", () => {
    const initial = "Draft\\n\\nFictional file";
    const first = editedAttachment({name:"note.txt", start:5,end:initial.length},initial,"New "+initial);
    const next = "New "+initial+" tail";
    const range = editedAttachment(first,"New "+initial,next);
    expect(next.slice(0,range.start)+next.slice(range.end)).toBe("New Draft tail");
  });
  it("resolves the clicked claim within the selected source and person", () => {
    const {person,source} = scenario();
    expect(inspectSavedEvidence(person,source.id,"thread:trip")?.claim?.value).toContain("cabin");
    expect(inspectSavedEvidence(person,person.sources[0].id,"thread:trip")?.claim).toBeUndefined();
    expect(inspectSavedEvidence(releasePreviewRecords()[4],source.id,"thread:trip")).toBeNull();
  });
  it("keeps both sides of a conversation, dates a plan and leaves its outcome open", () => {
    const {person,source} = scenario();
    source.label = "Planning call";
    expect(prepareConversation(person,[],today).message).toMatch(/Rowan offered to share the cabin map\. That promise is still open/i);
    expect(prepareConversation(person,[],today).message).toContain("Did the Cabin trip go ahead?");
    expect(prepareConversation(person,[],"2026-11-21").message).toContain("How are plans for the Cabin trip coming along?");
    source.observedAt = "2026-12-07";
    expect(prepareConversation(person,[],today).message).not.toMatch(/cabin/i);
  });
  it("only highlights changes supported by the saved conversation, with separate attribution", () => {
    const {person,source} = scenario();
    const before = structuredClone(person);
    person.sources.at(-1)!.ownerObservations = [{kind:"Plan",value:"Visit the pottery studio"}];
    expect(conversationTakeaways(person,person.sources.at(-1)!,before)).toEqual([{label:"Your plan",value:"Visit the pottery studio"}]);
    expect(conversationTakeaways(person,source)).toContainEqual({label:"Rowan Vale’s promise",value:"Share the cabin map"});
    person.sources.at(-1)!.speakerAttribution = "uncertain";
    expect(conversationTakeaways(person,person.sources.at(-1)!)).toEqual([]);
    expect(prepareConversation(person,[],today).message).not.toMatch(/cabin/i);
  });
  it("bounds repeated subjects while retaining searchable, attributed detail", () => {
    const {person,source} = scenario();
    for (let i=0;i<30;i++) person.durableFacts.push({id:"activity"+i,label:"Golf",value:"Practice course "+i,
      category:"Interest",firstObservedAt:source.observedAt,lastObservedAt:source.observedAt,sourceIds:[source.id]});
    const golf = relationshipPortrait(person,today).flatMap(g=>g.items).filter(i=>i.label==="Golf");
    expect(golf).toHaveLength(1);
    expect(golf[0].related).toHaveLength(1);
    expect(relationshipMemory(person,today).filter(r=>r.label==="Golf")).toHaveLength(30);
  });
  it("preserves distinct appointments described by the same executive title", () => {
    const {person,source} = scenario();
    for (const company of ["Juniper Lab","Copper Studio"]) {
      person.durableFacts.push({id:company,category:"Work",label:"Title",
        value:"Chief Financial Officer at "+company+", part-time, Feb 2025–Present",firstObservedAt:source.observedAt,
        lastObservedAt:source.observedAt,sourceIds:[source.id]});
    }
    const title = relationshipContactFields(person,today).find(f=>f.label==="Title");
    expect(title?.primary).toBeNull();
    expect(title?.values.map(item=>item.value)).toEqual(expect.arrayContaining(["Chief Financial Officer", ...["Juniper Lab","Copper Studio"].map(company=>"Chief Financial Officer at "+company+", part-time, Feb 2025–Present")]));
    expect(title?.values).toHaveLength(3);
    const copy: RelationshipRecord = structuredClone(person);
    expect(relationshipContactFields(copy,today)).toEqual(relationshipContactFields(person,today));
  });
});

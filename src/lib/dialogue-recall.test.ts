import { describe, expect, it } from "vitest";
import { relationshipDepthFixture } from "../../fixtures/relationship-depth";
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
  it("grounds the latest discussion and subsequent correspondence in their distinct sources",()=>{
    const [rowan]=relationshipDepthFixture().relationships;
    const brief=prepareConversation(rowan,[],today);
    const discussion=brief.paragraphs.find(p=>p.text.includes("you talked about the listening booth"));
    expect(discussion?.text).toContain("which might open in December if volunteers are available");
    expect(discussion?.evidence[0].sources[0]).toMatchObject({id:"pasted:workshop",observedAt:"2026-11-15"});
    const sent=brief.paragraphs.find(p=>p.text.includes("you sent the field guide"));
    expect(sent?.evidence[0].sources[0]).toMatchObject({source:"gmail",observedAt:"2026-11-19"});
    expect(brief.message).not.toMatch(/your open promise|Later evidence suggests|Email ·/i);
    expect(brief.message).toContain("You and Rowan met while recording the ferry interviews.");
    const meeting={id:"calendar-plan",label:"Reviewed calendar entry",observedAt:today,value:"Listening workshop planning",sources:[{source:"calendar" as const,label:"Studio",observedAt:today,href:"/moments#meeting"}]};
    const meetingBrief=prepareConversation(rowan,[],today,[{text:"Your workshop is scheduled.",evidence:[meeting]}]);
    const followUp=meetingBrief.paragraphs.find(p=>p.text.includes("When you meet"));
    expect(followUp?.text).toContain("where things stand with the listening booth");
    expect(followUp?.evidence.map(e=>e.id)).toEqual(["follow-up","calendar-plan"]);
    expect(prepareConversation(rowan,[],today,[{text:"A meeting is scheduled.",evidence:[{...meeting,value:"Quarterly finance meeting"}]}]).message).not.toContain("When you meet");
    rowan.sources=rowan.sources.filter(s=>!s.gmailImport);
    expect(prepareConversation(rowan,[],today).message).not.toContain("you sent the field guide");
  });
  it("follows a newer sourced change of plan from a message even after a substantive meeting",()=>{
    const [rowan]=relationshipDepthFixture().relationships;
    const meetingDay="2026-11-30";
    rowan.sources.push({id:"granola:studio",source:"transcript",label:"Workshop",observedAt:meetingDay,granola:{
      scope:"a".repeat(64),noteId:"not_workshop000000",version:meetingDay+"T12:00:00Z",digest:"b".repeat(64),relationshipId:rowan.id,
      importedAt:meetingDay+"T14:00:00Z",range:null,speakerReview:"named-pair",spans:[],url:null,
      observations:{metadata:"f".repeat(64),threads:[{topic:"the listening booth",state:"Might try the library room in January"}],promises:[]}}});
    const day="2026-12-01",update={topic:"Trip to the cabin",state:"Cancelled the trip to the cabin"};
    rowan.sources.push({id:"messages:december",label:"Manually pasted exchange",source:"manual",observedAt:day,messageExchange:{localTime:null,topics:[update]}});
    const changed=prepareConversation(rowan,[],today);
    const follow=changed.paragraphs.find(p=>p.text.includes("How are things looking after the change of plans?"));
    expect(follow?.text).toContain("In a Dec 1, 2026 message, Rowan said they cancelled the trip to the cabin.");
    expect(follow?.evidence[0].sources[0].id).toBe("messages:december");
    expect(changed.message).toContain("On Nov 30, 2026, you talked about the listening booth");
    rowan.sources.pop();
    expect(prepareConversation(rowan,[],today).message).not.toContain("cancelled the trip");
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

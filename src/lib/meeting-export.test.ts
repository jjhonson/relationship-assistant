import {describe,expect,it} from "vitest";
import {parseMeetingExport,meetingExportDay,hasUncertainMeetingSpeakers,speakerLabels,withoutMeetingExportFooter} from "./meeting-export";
import {transcriptParticipantHint} from "./home-identity";
import {looksLikePastedConversation} from "./conversational-capture";
import {createManualRelationshipRecord,mergeInteractionIntoRelationship,type InteractionExtraction} from "./relationship-record";
const header="Meeting Title: Fictional planning\nDate: Nov 11\nMeeting participants: Fictional Recorder\nTranscript:\n";
const people=[{id:"a",label:"Fictional Rowan"},{id:"b",label:"Fictional Avery"}];
describe("mixed meeting transcript formats",()=>{
  it("separates metadata, speaker labels and incidental mentions",()=>{
    const text=header+"Me: How are you?\nThem: Fictional Avery suggested a plan.";
    expect(parseMeetingExport(text)).toMatchObject({dateText:"Nov 11",participants:["Fictional Recorder"]});
    expect(transcriptParticipantHint(text,people)).toEqual({id:null,ambiguous:false});
    expect(hasUncertainMeetingSpeakers(text)).toBe(false);
    expect(transcriptParticipantHint(header+"Me: Hi.\nFictional Avery: Hello.",people)).toMatchObject({id:"b",ambiguous:false});
    expect(transcriptParticipantHint(header+"Fictional Rowan: Hi.\nFictional Recorder: Hello.",people)).toMatchObject({id:"a",ambiguous:false});
    expect(transcriptParticipantHint(header+"Me: Hi. Them: Fictional Avery was mentioned.",people)).toEqual({id:null,ambiguous:false});
  });
  it("recognizes unlabelled export bodies as conversations but does not invent speakers",()=>{
    const text=header+"We talked about several options. Fictional Avery was mentioned.";
    expect(looksLikePastedConversation(text)).toBe(true);
    expect(transcriptParticipantHint(text,people)).toEqual({id:null,ambiguous:false});
    expect(hasUncertainMeetingSpeakers(text)).toBe(true);
    expect(hasUncertainMeetingSpeakers(header+"Speaker 1: Good morning.\nSpeaker 2: Good morning.")).toBe(true);
    expect(parseMeetingExport("Could you summarize this? "+text)).toBeNull();
    expect(parseMeetingExport("Title: CFO")).toBeNull();
    expect(parseMeetingExport("Meeting Title: Fictional planning Date: Nov 11 Meeting participants: Fictional Recorder Transcript: Me: Hello. Them: Hello.")).toMatchObject({dateText:"Nov 11"});
  });
  it("uses a header date only and never invents a future or invalid date",()=>{
    expect(meetingExportDay("Nov 11","2026-11-29")).toEqual({day:"2026-11-11",assumedYear:true});
    expect(meetingExportDay("Nov 11, 2024","2026-11-29")).toEqual({day:"2024-11-11",assumedYear:false});
    expect(meetingExportDay("Dec 1","2026-11-29")).toBeNull();
    expect(meetingExportDay("Feb 29","2026-11-29")).toBeNull();
  });
  it("preserves existing reminders and does not assign new ones when attribution is uncertain",()=>{
    const record=createManualRelationshipRecord("Fictional contact");
    record.openLoops.push({commitment:"Send prior report",owner:"User",status:"Open",sourceIds:["old"]});
    record.stewardshipOpportunities.push({id:"old",reason:"Discuss prior project",trigger:"Next month",sourceIds:["old"],observedAt:"2026-10-01"});
    const extracted:InteractionExtraction={summary:"Discussed a project",relationshipContexts:[],relationshipRoles:[],tags:[],
      durableFacts:[],activeThreads:[],openLoops:[{owner:"User",commitment:"Unattributed promise",status:"Open"}],
      stewardshipOpportunities:[],unknowns:[]};
    const merged=mergeInteractionIntoRelationship(record,extracted,{id:"pasted:unlabelled",source:"manual",
      observedAt:"2026-11-11",label:"Manually pasted meeting or call",speakerAttribution:"uncertain"});
    expect(merged.openLoops).toEqual(record.openLoops);
    expect(merged.stewardshipOpportunities).toEqual(record.stewardshipOpportunities);
    expect(merged.lastInteractionAt).toBe("2026-11-11");
  });
});


describe("complete copied meeting exports including the source footer",()=>{
  const footer="\n\n---\n\nChat with meeting transcript: https://notes.granola.ai/t/fictional-fixture";
  it("does not count the footer as a third participant or invent a speaker",()=>{
    for(const body of [
      "Me: Hello.\nThem: Fictional Avery mentioned a project.\nMe: Good to hear.",
      "Me: Hello. Them: Fictional Avery mentioned a project. Me: Good to hear."
    ]){
      const text=header+body+footer;
      expect(parseMeetingExport(text)?.body).toBe(body);
      expect(speakerLabels(body+footer)).toEqual(["Me","Them"]);
      expect(transcriptParticipantHint(text,people)).toEqual({id:null,ambiguous:false});
      expect(hasUncertainMeetingSpeakers(text)).toBe(false);
    }
    const unlabelled=header+"The meeting covered a project and its timeline."+footer;
    expect(hasUncertainMeetingSpeakers(unlabelled)).toBe(true);
    expect(transcriptParticipantHint(unlabelled,people)).toEqual({id:null,ambiguous:false});
  });
  it("still detects conflicting speakers and does not mistake a link for transcript content",()=>{
    const conflicting=header+"Me: Hello.\nFictional Avery: Good morning."+footer;
    expect(transcriptParticipantHint(conflicting,people)).toEqual({id:"b",ambiguous:false});
    const group=header+"Me: Hello.\nFictional Rowan: Hi.\nFictional Avery: Hi."+footer;
    expect(transcriptParticipantHint(group,people)).toEqual({id:null,ambiguous:true});
    expect(parseMeetingExport("Meeting Title: Fictional meeting\nDate: Nov 11"+footer)).toBeNull();
    expect(parseMeetingExport(header+footer)).toBeNull();
    expect(withoutMeetingExportFooter("Me: Hello. Them: Hello. --- Chat with meeting transcript: https://notes.granola.ai/t/fictional-flat")).toBe("Me: Hello. Them: Hello.");
    expect(withoutMeetingExportFooter("Me: Hello.\nChat with meeting transcript: https://example.invalid/t/fixture")).toContain("example.invalid");
    expect(withoutMeetingExportFooter("Me: Hello."+footer+"\nThem: Another turn.")).toContain("Another turn.");
  });
});


describe("provider-neutral combined meeting material",()=>{
  const metadata="Meeting Title: Fictional planning\nDate: Nov 11\nMeeting Participants: Fictional Recorder\n";
  const summary="## Summary\n- **Action items:** Discuss a project with Fictional Avery.\nFictional Avery: A summary mention, not a speaker.\n"+"Long supplementary context. ".repeat(200)+"\n";
  const body="Me: How are you?\nThem: We discussed the new project.";
  for(const text of [metadata+summary+"## Transcript\n"+body,metadata+"**Transcript:**\n"+body+"\n"+summary]){
    it("separates notes from speaker/date evidence without requiring a vendor format",()=>{
      expect(parseMeetingExport(text)).toEqual({body,dateText:"Nov 11",participants:["Fictional Recorder"]});
      expect(transcriptParticipantHint(text,people)).toEqual({id:null,ambiguous:false});
      expect(hasUncertainMeetingSpeakers(text)).toBe(false);
    });
  }
  it("recognizes combined Markdown without metadata, while leaving the date unknown",()=>{
    expect(parseMeetingExport("## Summary\n- Topic\n## Transcript\n"+body)).toEqual({body,dateText:"",participants:[]});
    expect(parseMeetingExport("Could you summarize this?\n## Summary\n- Topic\n## Transcript\n"+body)).toBeNull();
  });
  it("does not use a summary's invented speaker labels to resolve unattributed dialogue",()=>{
    expect(hasUncertainMeetingSpeakers(metadata+"## Transcript\nWe talked about the project.\n"+summary)).toBe(true);
  });
});

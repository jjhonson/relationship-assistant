import {describe,expect,it} from "vitest";
import {parseMeetingExport,meetingExportDay,hasUncertainMeetingSpeakers} from "./meeting-export";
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

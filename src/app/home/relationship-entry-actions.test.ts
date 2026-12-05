import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
const mocks=vi.hoisted(()=>({
  listRelationships:vi.fn(),getRelationship:vi.fn(),getCapture:vi.fn(),listCapturesForRelationship:vi.fn(),savePersonalMoment:vi.fn(),
  saveReviewedPersonCapture:vi.fn(),learnFromNewPastedConversation:vi.fn(),saveContactAssertion:vi.fn(),
  saveQuickCaptureWithoutRedirect:vi.fn(),saveUniversalCaptureWithoutRedirect:vi.fn(),
  revalidatePath:vi.fn(),
}));
vi.mock("@/lib/relationship-store",()=>({
  readHomeSubmission: async () => ({people: await mocks.listRelationships()}),
  listRelationships:mocks.listRelationships,getRelationship:mocks.getRelationship,getCapture:mocks.getCapture,listCapturesForRelationship:mocks.listCapturesForRelationship,
  savePersonalMoment:mocks.savePersonalMoment,saveContactAssertion:mocks.saveContactAssertion,
}));
vi.mock("@/app/relationships/conversational-actions",()=>({saveReviewedPersonCapture:mocks.saveReviewedPersonCapture}));
vi.mock("@/app/relationships/actions",()=>({learnFromNewPastedConversation:mocks.learnFromNewPastedConversation}));
vi.mock("@/app/relationships/capture-actions",()=>({
  saveQuickCaptureWithoutRedirect:mocks.saveQuickCaptureWithoutRedirect,
  saveUniversalCaptureWithoutRedirect:mocks.saveUniversalCaptureWithoutRedirect,
}));
vi.mock("next/cache",()=>({revalidatePath:mocks.revalidatePath}));

import { submitHomeText, saveHomePhotoInput } from "./actions";
import { createManualRelationshipRecord } from "@/lib/relationship-record";
import { personAnswerEvidence } from "@/lib/relationship-entry";
import { pastedSubmissionDigest } from "@/lib/pasted-submission";
import { CapturePipelineError } from "@/lib/capture-failure";

const submissionId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
function fixtures(){
  const p=createManualRelationshipRecord("Rowan Taylor");
  p.id="rowan";
  const date="2024-04-12";
  p.lastInteractionAt=date;
  p.sources.push({id:"pasted:pet",label:"Fictional conversation",source:"manual",observedAt:date});
  p.durableFacts.push({id:"pet",label:"Dog's name",category:"Personal",value:"Cooper",sourceIds:["pasted:pet"],firstObservedAt:date,lastObservedAt:date});
  const other=createManualRelationshipRecord("Avery Morgan");
  other.id="avery";
  return {p,other};
}
function noWrites(){
  for(const spy of [mocks.savePersonalMoment,mocks.saveContactAssertion,mocks.saveReviewedPersonCapture,mocks.learnFromNewPastedConversation,mocks.saveQuickCaptureWithoutRedirect,mocks.saveUniversalCaptureWithoutRedirect,mocks.revalidatePath])expect(spy).not.toHaveBeenCalled();
}
const capture={kind:"note",source:"unspecified",interactionDate:"",dateEvidence:"unknown",summary:"New memory",question:""};
function response(intent:string,evidenceIds:string[]=[],answerText="",answerNote=""){
  return new Response(JSON.stringify({output:[{content:[{type:"output_text",text:JSON.stringify({intent,evidenceIds,answerText,answerNote,capture})}]}]}),{status:200});
}
describe("read-only person entry routing",()=>{
  beforeEach(()=>{
    vi.clearAllMocks();
    vi.stubEnv("NODE_ENV","development");
    vi.stubEnv("RA_DATASET_MODE","fictional");
    vi.stubEnv("RA_STORAGE_BACKEND","json");
    vi.stubEnv("OPENAI_API_KEY","");
    const {p,other}=fixtures();
    mocks.listRelationships.mockResolvedValue([p,other]);
    mocks.listCapturesForRelationship.mockResolvedValue([]);
    mocks.getRelationship.mockResolvedValue(p);
    mocks.saveReviewedPersonCapture.mockResolvedValue({saved:true,destination:"/relationships/rowan"});
  });
  afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();});
  it("answers an indirect question from local saved evidence with zero write calls",async()=>{
    const r=await submitHomeText({text:"Remind me of his dog's name",submissionId,contextRelationshipId:"rowan"});
    expect(r).toMatchObject({state:"answer",evidence:[{value:"Cooper"}],offline:true});
    noWrites();
  });
  it("does not convert missing information, a correction, or a different person into a saved note",async()=>{
    for(const text of ["What's his wife's name?","Actually his dog's name is Charlie.","What do we know about Avery Morgan?"]){
      const r=await submitHomeText({text,submissionId,contextRelationshipId:"rowan"});
      expect(r).toMatchObject({state:"answer",evidence:[]});
    }
    noWrites();
  });
  it("cannot force a question into a note via capture choices or a misclassified model response",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const fetchMock=vi.fn(async()=>response("addition"));
    vi.stubGlobal("fetch",fetchMock);
    const r=await submitHomeText({text:"What is his dog's name",submissionId,contextRelationshipId:"rowan",choices:{kind:"note",relationshipId:"rowan"}});
    expect(r).toMatchObject({state:"answer",retainInput:true,evidence:[]});
    expect(fetchMock).toHaveBeenCalledOnce();
    noWrites();
  });
  it("uses model-selected evidence without exposing other records or updating contact recency",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const {p}=fixtures();
    const id=personAnswerEvidence(p,"2026-11-27","dog")[0].id;
    const fetchMock=vi.fn(async(_url:unknown,init?:RequestInit)=>{
      const payload=JSON.parse(String(init?.body));
      expect(payload.input).not.toContain("Avery Morgan");
      expect(payload.store).toBe(false);
      return response("question",[id],"The recorded name of his dog is Cooper.");
    });
    vi.stubGlobal("fetch",fetchMock);
    const r=await submitHomeText({text:"What was his dog's name?",submissionId,contextRelationshipId:"rowan"});
    expect(r).toMatchObject({state:"answer",message:"The recorded name of his dog is Cooper.",evidence:[{value:"Cooper"}],offline:false});
    noWrites();
  });
  it("passes a clearly classified new memory through the established capture path",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    vi.stubGlobal("fetch",vi.fn(async()=>response("addition")));
    const r=await submitHomeText({text:"He enjoys pottery.",submissionId,contextRelationshipId:"rowan"});
    expect(r).toMatchObject({state:"saved",destination:"/relationships/rowan"});
    expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledOnce();
    expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledWith("rowan",expect.objectContaining({text:"He enjoys pottery.",kind:"note",interactionDate:"",returnToRelationship:true}));
  });
  it("rejects a question with a photo before invoking the image write path",async()=>{
    const form=new FormData();
    form.set("note","What is his dog's name?");
    form.set("photo",new File(["fixture"],"photo.jpg",{type:"image/jpeg"}));
    await expect(saveHomePhotoInput(form,"rowan")).rejects.toThrow("Questions or corrections");
    noWrites();
  });
  it("returns a successfully linked screenshot to its relationship, with the memory accessible",async()=>{
    const form=new FormData();
    form.set("note","Professional profile screenshot");
    form.set("photo",new File(["fixture"],"profile.png",{type:"image/png"}));
    mocks.saveUniversalCaptureWithoutRedirect.mockResolvedValue({error:null,captureId:"capture-1"});
    mocks.getCapture.mockResolvedValue({id:"capture-1",status:"interpreted",contextRelationshipId:"rowan",people:[{resolution:"linked",relationshipId:"rowan"}]});
    const r=await saveHomePhotoInput(form,"rowan");
    expect(r).toEqual({destination:"/relationships/rowan?memorySaved=capture-1"});
    expect(mocks.getCapture).toHaveBeenCalledWith("capture-1");
    expect(mocks.saveUniversalCaptureWithoutRedirect).toHaveBeenCalledOnce();
  });
  it("keeps an unresolved screenshot or a Home capture in saved-memory review",async()=>{
    const form=new FormData();
    form.set("note","Professional profile screenshot");
    form.set("photo",new File(["fixture"],"profile.png",{type:"image/png"}));
    mocks.saveUniversalCaptureWithoutRedirect.mockResolvedValue({error:null,captureId:"capture-1"});
    mocks.getCapture.mockResolvedValue({id:"capture-1",status:"pending",contextRelationshipId:"rowan",people:[]});
    expect(await saveHomePhotoInput(form,"rowan")).toEqual({destination:"/captures/capture-1"});
    mocks.getCapture.mockClear();
    expect(await saveHomePhotoInput(form)).toEqual({destination:"/captures/capture-1"});
    expect(mocks.getCapture).not.toHaveBeenCalled();
  });

  it("routes a dated received email to structured conversation capture even when quoted text describes changes or asks questions",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    vi.stubEnv("RELATIONSHIP_USER_TIME_ZONE","America/Denver");
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-11-28T00:53:00.000Z"));
    try{
      const message="Email from Rowan on Nov 20 following our meeting:\nHi,\nWe're no longer pursuing the old project. I think we can revisit later. Could we talk then? Avery Morgan is involved.";
      const fetchMock=vi.fn(async()=>response("change"));
      vi.stubGlobal("fetch",fetchMock);
      const result=await submitHomeText({text:message,submissionId,contextRelationshipId:"rowan"});
      expect(result).toMatchObject({state:"saved",destination:"/relationships/rowan"});
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledOnce();
      expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledWith("rowan",expect.objectContaining({text:message,kind:"conversation",source:"email",interactionDate:"2026-11-20",submissionId}));
      expect(mocks.saveQuickCaptureWithoutRedirect).not.toHaveBeenCalled();
    }finally{vi.useRealTimers();}
  });
  it("asks for the sent date, not a quoted relative date, if the date is unknown",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const result=await submitHomeText({text:"Email from Rowan:\nI spoke with Avery yesterday. We should catch up.",submissionId,contextRelationshipId:"rowan"});
    expect(result).toMatchObject({state:"clarify",field:"date",kind:"conversation"});
    noWrites();
  });
  it("does not attach a different or unknown sender to the selected person",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    for(const sender of ["Avery Morgan","Rowan Differentperson","Unlisted Person"]){
      const result=await submitHomeText({text:"Email from "+sender+" on Nov 20:\nA new update.",submissionId,contextRelationshipId:"rowan"});
      expect(result).toMatchObject({state:"answer",retainInput:true});
    }
    noWrites();
  });

  it("captures a dated sent follow-up even when its body contains questions, hypothetical plans and other names",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    vi.stubEnv("RELATIONSHIP_USER_TIME_ZONE","America/Denver");
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-11-28T01:24:00.000Z"));
    try{
      const message="Email I sent on Nov 19th to Rowan - following up from our meeting. Their email address is: rowan@example.com\nRowan,\nI think we could revisit the fictional project. What would a sensible plan look like? Avery Morgan may be involved. I would prefer to test it before agreeing to a date.";
      const fetchMock=vi.fn(async()=>response("question"));
      vi.stubGlobal("fetch",fetchMock);
      const r=await submitHomeText({text:message,submissionId,contextRelationshipId:"rowan"});
      expect(r).toMatchObject({state:"saved",destination:"/relationships/rowan"});
      expect(fetchMock).not.toHaveBeenCalled();
      expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledOnce();
      expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledWith("rowan",expect.objectContaining({text:message,kind:"conversation",source:"email",interactionDate:"2026-11-19",submissionId}));
      expect(mocks.saveQuickCaptureWithoutRedirect).not.toHaveBeenCalled();
    }finally{vi.useRealTimers();}
  });
  it("does not attach correspondence sent to another person or invent a missing sent date",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    expect(await submitHomeText({text:"Email I sent to Avery Morgan on Nov 19th:\nCan we talk?",submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"answer",retainInput:true});
    expect(await submitHomeText({text:"Email I sent to Rowan:\nI spoke with someone yesterday.",submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"clarify",field:"date",kind:"conversation"});
    noWrites();
  });

  it("continues a dated scoped transcript without reclassifying it and ignores incidental named people",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const fetchMock=vi.fn(async()=>response("question"));
    vi.stubGlobal("fetch",fetchMock);
    const text="Meeting\nNov 11\nRowan Taylor: Avery Morgan is considering a project.\nMe: Interesting.";
    const result=await submitHomeText({text,submissionId,contextRelationshipId:"rowan",
      choices:{kind:"conversation",reviewedConversationSource:"meeting",interactionDate:"2025-11-11"}});
    expect(result).toMatchObject({state:"saved"});
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledWith("rowan",expect.objectContaining({
      text,kind:"conversation",source:"meeting",interactionDate:"2025-11-11",submissionId}));
  });
  it("recovers an exact previously committed transcript without another model call",async()=>{
    const {p,other}=fixtures();
    const text="Rowan Taylor: A second conversation.\nMe: That's interesting.";
    const sourceLabel="Manually pasted meeting or call",interactionDate="2025-11-11";
    p.sources.push({id:"pasted:"+submissionId,source:"manual",observedAt:interactionDate,label:sourceLabel,
      submissionDigest:pastedSubmissionDigest({transcript:text,interactionDate,sourceLabel})});
    mocks.listRelationships.mockResolvedValue([p,other]);
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan",choices:{interactionDate}}))
      .toMatchObject({state:"saved",destination:"/relationships/rowan?meetingSaved="+encodeURIComponent("pasted:"+submissionId)});
    expect(await submitHomeText({text:"Different text",submissionId,contextRelationshipId:"rowan"}))
      .toMatchObject({state:"failed",stage:"validate"});
    expect(fetchMock).not.toHaveBeenCalled();
    noWrites();
  });
  it("reports a safe extraction-stage failure without exposing private error content",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const text="Rowan Taylor: A second conversation.\nMe: That's interesting.";
    mocks.saveReviewedPersonCapture.mockRejectedValueOnce(new CapturePipelineError("extract"));
    const result=await submitHomeText({text,submissionId,contextRelationshipId:"rowan",
      choices:{kind:"conversation",reviewedConversationSource:"meeting",interactionDate:"2025-11-11"}});
    expect(result).toMatchObject({state:"failed",stage:"extract"});
    expect(JSON.stringify(result)).not.toContain(text);
  });

  it("saves a direct title clarification in the selected record without a model call",async()=>{
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    const text="Actually, his title is Chief Financial Officer.";
    mocks.saveContactAssertion.mockResolvedValue({relationshipId:"rowan",duplicate:false});
    expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan"}))
      .toMatchObject({state:"saved",destination:"/relationships/rowan?contactUpdated="+submissionId});
    expect(mocks.saveContactAssertion).toHaveBeenCalledWith("rowan",text,submissionId,"Rowan Taylor");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.saveReviewedPersonCapture).not.toHaveBeenCalled();
  });
  it("never treats a question, imported file or uncertain field as correction authority",async()=>{
    for(const input of [
      {text:"Is his title CFO?"},
      {text:"I think his title is CFO."},
      {text:"Actually, his title is CFO or CEO."},
      {text:"Title: CFO",importedTextFile:true},
      {text:"Email from Avery Morgan:\nTitle: CFO"},
    ]){
      await submitHomeText({...input,submissionId,contextRelationshipId:"rowan"});
    }
    expect(mocks.saveContactAssertion).not.toHaveBeenCalled();
  });

  it("answers a supported Home network-role question from saved records without any model or write",async()=>{
    const {p,other}=fixtures();
    p.durableFacts.push({id:"title",category:"Work",label:"Title",value:"Chief Financial Officer (CFO)",
      sourceIds:["pasted:pet"],firstObservedAt:"2024-04-12",lastObservedAt:"2024-04-12"});
    mocks.listRelationships.mockResolvedValue([p,other]);
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    const result=await submitHomeText({text:"Which CFO's do I know?",submissionId});
    expect(result).toMatchObject({state:"answer",evidence:[{relationshipId:"rowan",label:"Rowan Taylor",value:"Chief Financial Officer"}]});
    expect(fetchMock).not.toHaveBeenCalled();noWrites();
  });

  it("answers employer queries and recognized unsupported network questions without model or write calls",async()=>{
    const {p,other}=fixtures();
    p.durableFacts.push({id:"company",category:"Work",label:"Company",value:"Example Labs",
      sourceIds:["pasted:pet"],firstObservedAt:"2024-04-12",lastObservedAt:"2024-04-12"});
    mocks.listRelationships.mockResolvedValue([p,other]);
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    expect(await submitHomeText({text:"Who do I know at Example Labs?",submissionId})).toMatchObject({
      state:"answer",evidence:[{relationshipId:"rowan",label:"Rowan Taylor",value:"Example Labs"}]});
    expect(await submitHomeText({text:"Who do I know who lives near Boston?",submissionId,choices:{kind:"note",relationshipId:"rowan"}})).toMatchObject({
      state:"answer",evidence:[],message:expect.stringContaining("Nothing was saved")});
    expect(fetchMock).not.toHaveBeenCalled();noWrites();
  });

  it("captures a structured meeting export with Me/Them or no speakers in the selected record",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-11-29T18:00:00Z"));
    try{
      const header="Meeting Title: Fictional project discussion\nDate: Nov 11\nMeeting participants: Fictional recorder\nTranscript:\n";
      const fetchMock=vi.fn(async()=>response("question"));vi.stubGlobal("fetch",fetchMock);
      for(const body of [
        "Me: Hello.\nThem: Avery Morgan has a project.\nMe: What is the next step?\nThem: We discussed the timeline.",
        "Me: Hello. Them: Avery Morgan has a project. Me: What is the next step? Them: We discussed the timeline.",
        "We discussed product ideas. Avery Morgan was mentioned. What comes next? There were several options."
      ]){
        // Exercise a complete export, not just the meeting header and body.
        const text=header+body+"\n\n---\n\nChat with meeting transcript: https://notes.granola.ai/t/fictional-fixture";
        const initial=await submitHomeText({text,submissionId,contextRelationshipId:"rowan"});
        expect(initial).toMatchObject({state:"saved"});
        expect(mocks.saveReviewedPersonCapture).toHaveBeenLastCalledWith("rowan",expect.objectContaining({text,kind:"conversation",source:"meeting",interactionDate:"2026-11-11"}));
      }
      expect(fetchMock).not.toHaveBeenCalled();
    }finally{vi.useRealTimers();}
  });
  it("keeps explicit conflicting speakers and participant rosters from being filed under the open contact",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    for(const text of [
      "Meeting Title: Fictional meeting\nDate: Nov 11, 2025\nMeeting participants: Fictional recorder\nTranscript:\nMe: Hello.\nAvery Morgan: Hello.",
      "Meeting Title: Fictional meeting\nDate: Nov 11, 2025\nMeeting participants: Fictional recorder, Avery Morgan\nTranscript:\nMe: Hello.\nThem: Hi.",
      "Meeting Title: Fictional group\nDate: Nov 11, 2025\nMeeting participants: Fictional recorder\nTranscript:\nMe: Hello.\nRowan Taylor: Hi.\nAvery Morgan: Hi."
    ]){
      expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"answer",retainInput:true});
    }
    noWrites();
  });

  it("explains a named mismatch or unresolved participants on the actual open record",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const header="Meeting Title: Fictional planning\nDate: Nov 11, 2025\nTranscript:\n";
    const footer="\n\n---\n\nChat with meeting transcript: https://notes.granola.ai/t/fictional-fixture";
    const mismatched=await submitHomeText({text:header+"Me: Hello.\nAvery Morgan: Hello."+footer,submissionId,contextRelationshipId:"rowan"});
    expect(mismatched).toMatchObject({state:"answer",retainInput:true,message:expect.stringContaining("This record is for Rowan Taylor, but the pasted material appears to concern Avery Morgan")});
    const ambiguous=await submitHomeText({text:header+"Me: Hello.\nRowan Taylor: Hi.\nAvery Morgan: Hi."+footer,submissionId,contextRelationshipId:"rowan"});
    expect(ambiguous).toMatchObject({state:"answer",retainInput:true,message:expect.stringContaining("You're on Rowan Taylor's relationship. I couldn't confidently resolve")});
    noWrites();
  });

  it("saves a summary plus transcript once, preserving the full input for extraction",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    vi.useFakeTimers({toFake:["Date"]});vi.setSystemTime(new Date("2026-11-29T18:00:00Z"));
    try{
      const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
      const text="Meeting Title: Fictional planning\nDate: Nov 11\n## Summary\n- **Action items:** Avery Morgan is mentioned.\n"+"Supplementary context. ".repeat(250)+"\n## Transcript\nMe: How are you?\nThem: We discussed the project.";
      expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"saved"});
      expect(mocks.saveReviewedPersonCapture).toHaveBeenCalledExactlyOnceWith("rowan",expect.objectContaining({text,kind:"conversation",source:"meeting",interactionDate:"2026-11-11"}));
      expect(fetchMock).not.toHaveBeenCalled();
    }finally{vi.useRealTimers();}
  });
  it("does not save multiple explicit transcript sections as one encounter",async()=>{
    const text="Meeting Title: Fictional planning\n## Transcript\nMe: First.\nThem: First.\n## Transcript\nMe: Second.\nThem: Second.";
    expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"answer",retainInput:true,message:expect.stringContaining("more than one transcript")});noWrites();
  });
  it("distinguishes provider quota from invalid model output without exposing private error details",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    for(const [payload,status,expected] of [[{error:{code:"insufficient_quota",message:"SECRET"}},429,"insufficient credits"],[{output:[]},200,"expected format"],[{status:"incomplete"},200,"incomplete"] ] as const){
      vi.stubGlobal("fetch",vi.fn(async()=>new Response(JSON.stringify(payload),{status})));
      const result=await submitHomeText({text:"He enjoys pottery.",submissionId,contextRelationshipId:"rowan"});
      expect(result).toMatchObject({state:"failed",stage:"interpret",message:expect.stringContaining(expected)});
      expect(JSON.stringify(result)).not.toContain("SECRET");noWrites();
    }
  });

  it("accepts several direct natural-language contact updates as one scoped save",async()=>{
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    const text='The name of Rowan\'s company is "Example Labs"\nHis title is "Co-founder"\nHis LinkedIn page is https://www.linkedin.com/in/fictional-fixture/';
    mocks.saveContactAssertion.mockResolvedValue({relationshipId:"rowan",duplicate:false});
    expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"saved"});
    expect(mocks.saveContactAssertion).toHaveBeenCalledExactlyOnceWith("rowan",text,submissionId,"Rowan Taylor");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.saveReviewedPersonCapture).not.toHaveBeenCalled();
  });

  it("saves title, email and LinkedIn shorthand together without calling the model",async()=>{
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    const text="Title is CEO\nEmail is rowan@example.test\nLinkedin is https://www.linkedin.com/in/fictional-fixture/";
    mocks.saveContactAssertion.mockResolvedValue({relationshipId:"rowan",duplicate:false});
    expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"saved",destination:"/relationships/rowan?contactUpdated="+submissionId});
    expect(mocks.saveContactAssertion).toHaveBeenCalledExactlyOnceWith("rowan",text,submissionId,"Rowan Taylor");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(mocks.saveReviewedPersonCapture).not.toHaveBeenCalled();
  });
  it("saves the ordinary 'company is named' phrasing directly with no model call",async()=>{
    const fetchMock=vi.fn();vi.stubGlobal("fetch",fetchMock);
    const text='Rowan\'s Company is named "Example Labs"\nRowan\'s title is "Co-founder"';
    mocks.saveContactAssertion.mockResolvedValue({relationshipId:"rowan",duplicate:false});
    expect(await submitHomeText({text,submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"saved"});
    expect(mocks.saveContactAssertion).toHaveBeenCalledExactlyOnceWith("rowan",text,submissionId,"Rowan Taylor");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("uses one semantic call to propose unusual wording and only writes after explicit review",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const text="For Rowan's company, use Example Labs. The title should read Co-founder.";
    const updates=[{field:"Company",value:"Example Labs",quote:"For Rowan's company, use Example Labs."},
      {field:"Title",value:"Co-founder",quote:"The title should read Co-founder."}];
    const fetchMock=vi.fn(async(_url:unknown,init?:RequestInit)=>{
      const body=JSON.parse(String(init?.body));
      expect(body.store).toBe(false);
      expect(JSON.parse(body.input).contactReviewAllowed).toBe(true);
      expect(body.input).not.toContain("Avery Morgan");
      return new Response(JSON.stringify({output:[{content:[{type:"output_text",text:JSON.stringify({
        intent:"contact-update",evidenceIds:[],answerText:"",answerNote:"",capture,contactUpdates:updates
      })}]}]}),{status:200});
    });
    vi.stubGlobal("fetch",fetchMock);
    const review=await submitHomeText({text,submissionId,contextRelationshipId:"rowan"});
    expect(review).toMatchObject({state:"contact-review",personLabel:"Rowan Taylor",updates:[{field:"Company",value:"Example Labs"},{field:"Title",value:"Co-founder"}]});
    noWrites();expect(fetchMock).toHaveBeenCalledOnce();
    if(review.state!=="contact-review")throw Error("Expected review");
    mocks.saveContactAssertion.mockResolvedValue({relationshipId:"rowan",duplicate:false});
    expect(await submitHomeText({text:review.confirmationText,submissionId,contextRelationshipId:"rowan"})).toMatchObject({state:"saved"});
    expect(mocks.saveContactAssertion).toHaveBeenCalledExactlyOnceWith("rowan",review.confirmationText,submissionId,"Rowan Taylor");
    expect(fetchMock).toHaveBeenCalledOnce();
  });
  it("does not allow a model proposal to authorize a write from a question, wrong person, or imported file",async()=>{
    vi.stubEnv("OPENAI_API_KEY","fixture");
    const fetchMock=vi.fn(async()=>new Response(JSON.stringify({output:[{content:[{type:"output_text",text:JSON.stringify({
      intent:"contact-update",evidenceIds:[],answerText:"",answerNote:"",capture,
      contactUpdates:[{field:"Company",value:"Example Labs",quote:"Example Labs"}]
    })}]}]}),{status:200}));
    vi.stubGlobal("fetch",fetchMock);
    for(const input of [
      {text:"Is his company Example Labs?"},
      {text:"Avery Morgan's company is named Example Labs"},
      {text:"Company: Example Labs",importedTextFile:true},
      {text:"Maybe his company is Example Labs."}
    ]){
      const result=await submitHomeText({...input,submissionId,contextRelationshipId:"rowan"});
      expect(result.state).not.toBe("contact-review");expect(result.state).not.toBe("saved");
    }
    noWrites();
  });

});

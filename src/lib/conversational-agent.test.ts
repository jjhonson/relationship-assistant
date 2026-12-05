import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { submitHomeText } from "../app/home/actions";
import { previousImageReceipt, saveNewImageCapture, saveNewCapture, correctOwnerObservation, getRelationship, listPersonalMoments, listRelationships, saveRelationship } from "./relationship-store";
import { createManualRelationshipRecord } from "./relationship-record";
import { framedDay, framedMeeting } from "./framed-meeting";
import { selectHomeOpportunities } from "./home-view";
import { applyHomeDismissalFollowup, applyHomeOpportunityFeedback, homeDismissalReceipt, homeOpportunityToken } from "./home-opportunity-feedback";
import { roleIntention } from "./meeting-observations";

vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("next/navigation",()=>({redirect:vi.fn()}));
const submit = (text:string, options:Partial<Parameters<typeof submitHomeText>[0]>={}) =>
  submitHomeText({text,submissionId:randomUUID(),...options});
const frame = "Here’s my November 11 conversation with Rowan Vale\nSpeaker 1: My spouse’s name is Ellis.\nConference Room: I’ll let you know if I accept a new role.";
const cwd = process.cwd();
describe("deliberate dialogue through the capture and evidence store",()=>{
  let dir:string;
  beforeEach(async()=>{
    dir=await mkdtemp(path.join(tmpdir(),"ra-dialogue-"));
    process.chdir(dir);
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-12-04T18:00:00Z"));
    vi.stubEnv("NODE_ENV","development");
    vi.stubEnv("RA_DATASET_MODE","fictional");
    vi.stubEnv("RA_STORAGE_BACKEND","json");
    vi.stubEnv("OPENAI_API_KEY","");
    vi.stubGlobal("fetch",vi.fn(()=>{throw Error("Unexpected provider request");}));
  });
  afterEach(async()=>{
    process.chdir(cwd);await rm(dir,{recursive:true,force:true});
    vi.useRealTimers();vi.unstubAllGlobals();vi.unstubAllEnvs();
  });
  it("resolves a new dated participant, asks only for attribution and preserves receipt and scope",async()=>{
    const request = {submissionId:randomUUID()};
    const choose=await submit(frame,request);
    if(choose.state!=="clarify")throw Error(JSON.stringify(choose));
    expect(choose).toMatchObject({field:"person",choices:{newPersonLabel:"Rowan Vale"}});
    const who=await submit(frame,{...request,choices:choose.choices});
    if(who.state!=="clarify")throw Error("expected speaker choice");
    expect(who).toMatchObject({field:"speaker",choices:{interactionDate:"2026-11-11"}});
    expect(await listRelationships()).toHaveLength(0);
    const choices={...who.choices,ownerSpeaker:"Conference Room"};
    const saved=await submit(frame,{...request,choices});
    expect(saved).toMatchObject({state:"saved"});
    expect(await submit(frame,{...request,choices})).toMatchObject({state:"saved",dialogue:{personId:request.submissionId,personLabel:"Rowan Vale"}});
    expect(await submit(frame,{...request,choices:{...choices,ownerSpeaker:"Speaker 1"}})).toMatchObject({state:"failed"});
    const [person]=await listRelationships();
    expect(await submit(frame,{choices:{...choices,relationshipId:person.id,ownerSpeaker:"Speaker 1"}})).toMatchObject({state:"failed"});
    expect(person.lastInteractionAt).toBe("2026-11-11");
    expect(person.durableFacts.map(f=>f.value)).toEqual(["Ellis"]);
    expect(person.openLoops).toEqual([]);
    expect(person.sources.at(-1)?.ownerObservations).toEqual([{kind:"Plan",value:roleIntention}]);
    expect(await readFile(".data/relationships.json","utf8")).not.toContain("Conference Room:");
    const ctx = {contextRelationshipId:person.id,dialogue:{personId:person.id,personLabel:person.personLabel,introductionSource:"pasted:"+request.submissionId}};
    expect(await submit("At the neighborhood workshop.",ctx)).toMatchObject({state:"saved"});
    expect(await submit("What is their spouse’s name?",ctx)).toMatchObject({state:"answer",message:expect.stringContaining("Ellis")});
    expect(await submit("Gmail",ctx)).toMatchObject({state:"answer",message:expect.stringContaining("unavailable")});
    expect(await submit("skip",ctx)).toMatchObject({state:"answer",dialogue:{}});
    expect(await submit("At the library.",{...ctx,dialogue:{...ctx.dialogue,personLabel:"A different name"}})).toMatchObject({state:"answer",retainInput:true});
    expect((await getRelationship(person.id))?.lastInteractionAt).toBe("2026-11-11");
    expect(fetch).not.toHaveBeenCalled();
  });
  it("matches an attributed intention only after a separate explicit event, validates feedback and correction",async()=>{
    const p=createManualRelationshipRecord("Rowan Vale");await saveRelationship(p);
    const ctx={contextRelationshipId:p.id};
    const text=frame.replaceAll("Speaker 1:","Them:").replaceAll("Conference Room:","Me:");
    expect(await submit(text,ctx)).toMatchObject({state:"saved"});
    expect(selectHomeOpportunities(await listRelationships(),"User")).toEqual([]);
    expect(await submit("What if I accepted a new role today?",ctx)).toMatchObject({state:"answer"});
    expect(await submit("I accepted a new role today.",ctx)).toMatchObject({state:"saved"});
    const person=(await getRelationship(p.id))!;
    const [notice]=selectHomeOpportunities([person],"User");
    expect(notice).toMatchObject({kind:"role-update",evidence:[{observedAt:"2026-11-11"},{observedAt:"2026-12-04"}]});
    const token=homeOpportunityToken(person,notice);
    const day="2026-12-04";
    expect(()=>applyHomeOpportunityFeedback(person,token,"done","User",day)).toThrow();
    const hidden=applyHomeOpportunityFeedback(person,token,"dismiss","User",day);
    const receipt=homeDismissalReceipt(person,hidden,token,"User",day);
    expect(selectHomeOpportunities([hidden],"User")).toEqual([]);
    expect(selectHomeOpportunities([applyHomeDismissalFollowup(hidden,receipt,"undo","User",day)],"User")).toEqual([notice]);
    const source=person.sources.find(s=>s.ownerObservations?.some(i=>i.value===roleIntention))!;
    await correctOwnerObservation(p.id,source.id,source.ownerObservations![0],"I enjoy pottery.");
    expect(selectHomeOpportunities(await listRelationships(),"User")).toEqual([]);
    expect((await getRelationship(p.id))?.lastInteractionAt).toBe("2026-11-11");
  });
  it("supports local preparation, historical and adjacent expertise, narrowing and original private Moments",async()=>{
    for(const [name,experience] of [["Rowan Vale","led acquisition integration"],["Lane Moss","supported acquisition integration"]]){
      expect(await submit("I plan to meet "+name)).toMatchObject({state:"saved"});
      const p=(await listRelationships()).find(item=>item.personLabel===name)!;
      expect(p.lastInteractionAt).toBeNull();
      const text="Here's my November 12 conversation with "+name+"\nMe: I compare testing to rehearsal.\nMe: I compare testing to rehearsal.\nMe: My friend said I enjoy tennis.\nThem: I "+experience+".";
      await submit(text,{contextRelationshipId:p.id});
      expect((await getRelationship(p.id))?.sources.at(-1)?.ownerObservations).toEqual([{kind:"Analogy",value:"testing to rehearsal"}]);
    }
    const both=await submit("Who has acquisition integration experience?");
    if(both.state!=="answer")throw Error("expected lookup");
    expect(both.evidence.map(x=>x.status).sort()).toEqual(["Adjacent experience · leadership unconfirmed","Recorded leadership experience"]);
    expect(await submit("Only leaders",{dialogue:{network:"integration"}})).toMatchObject({state:"answer",evidence:[{label:"Rowan Vale"}]});
    expect(await submit("Prepare for a conversation with Rowan Vale")).toMatchObject({state:"answer",evidence:expect.arrayContaining([expect.objectContaining({label:"Last recorded contact"})])});
    expect(await submit("I liked a radio documentary.",{moments:true})).toMatchObject({state:"saved"});
    expect(await listPersonalMoments()).toMatchObject([{consideration:"private",description:"I liked a radio documentary."}]);
    expect(fetch).not.toHaveBeenCalled();
  });
  it("uses a single mocked extraction after reviewed alias attribution, with no classifier or raw retention",async()=>{
    const person=createManualRelationshipRecord("Rowan Vale");
    await saveRelationship(person);
    vi.stubEnv("OPENAI_API_KEY","fictional-test-only");
    const provider=vi.fn(async (url:string,init:RequestInit)=>{
      expect(url).toBe("https://api.openai.com/v1/responses");
      const request=JSON.parse(String(init.body));
      expect(request.store).toBe(false);
      expect(request.text.format.name).toBe("relationship_interaction_extraction");
      expect(request.input).toContain("Me: I’ll let you know if I accept a new role.");
      expect(request.input).toContain("Them: My spouse’s name is Ellis.");
      return Response.json({output:[{content:[{type:"output_text",text:JSON.stringify({
        summary:"Family detail recorded.",relationshipContexts:[],relationshipRoles:[],tags:[],durableFacts:[
          {existingFactId:"",category:"Family",label:"Spouse",value:"Ellis"}],activeThreads:[],
        openLoops:[{owner:"User",commitment:"Notify Rowan about the new role",status:"Open"}],stewardshipOpportunities:[],unknowns:[],
      })}]}]});
    });
    vi.stubGlobal("fetch",provider);
    const request={submissionId:randomUUID(),contextRelationshipId:person.id};
    const question=await submit(frame,request);
    expect(question).toMatchObject({state:"clarify",field:"speaker"});
    expect(provider).not.toHaveBeenCalled();
    if(question.state!=="clarify")throw Error("expected speaker choice");
    const choices={...question.choices,ownerSpeaker:"Conference Room"};
    await submit(frame,{...request,choices});
    await submit(frame,{...request,choices});
    expect(provider).toHaveBeenCalledTimes(1);
    expect((await getRelationship(person.id))?.openLoops).toEqual([]);
    expect(await readFile(".data/relationships.json","utf8")).not.toContain("Speaker 1:");
  });

  it("does not attach another person's saved image receipt or suggest a role update without an intention",async()=>{
    const first=createManualRelationshipRecord("Kit Finch"),other=createManualRelationshipRecord("Lane Moss");
    await saveRelationship(first); await saveRelationship(other);
    const request=randomUUID(), observation={note:"",sourceText:"",visualDetails:"An invented card."};
    const image=await saveNewImageCapture(observation,first.id,request);
    expect(await previousImageReceipt(request,first.id)).toBe(image.id);
    expect((await saveNewImageCapture(observation,first.id,request)).id).toBe(image.id);
    await expect(previousImageReceipt(request,other.id)).rejects.toThrow();
    await expect(saveNewCapture("",first.id,{requestId:request})).rejects.toThrow();
    expect(await submit("I accepted a new role today.",{contextRelationshipId:other.id})).toMatchObject({state:"saved"});
    expect(selectHomeOpportunities(await listRelationships(),"User")).toHaveLength(0);
    expect(await submit("Who has acquisition integration experience?")).toMatchObject({state:"answer",evidence:[]});
    expect((await listRelationships()).every(p=>p.lastInteractionAt===null)).toBe(true);
  });

  it("holds quoted, multi-party, duplicate and conflicting identities and unexpected dates for review",async()=>{
    const people=["Rowan Vale","Rowan Vale","Lane Moss"].map(name=>createManualRelationshipRecord(name));
    for(const p of people)await saveRelationship(p);
    expect(await submit(frame)).toMatchObject({state:"clarify",field:"person"});
    expect(await submit(frame,{contextRelationshipId:people[2].id})).toMatchObject({state:"answer",retainInput:true});
    expect(await submit(frame.replace("with Rowan Vale","with Rowan Vale and Lane Moss"))).toMatchObject({state:"answer",retainInput:true});
    const anonymous="Meeting Title: Catch up\nDate: November 11, 2026\nTranscript:\nSpeaker 1: My spouse’s name is Ellis.\nSpeaker 2: Interesting.";
    expect(await submit(anonymous,{contextRelationshipId:people[0].id})).toMatchObject({state:"answer",retainInput:true});
    expect(await submit(frame+"\nAn unattributed continuation")).toMatchObject({state:"answer",retainInput:true});
    expect(await submit("“"+frame+"”")).toMatchObject({state:"answer",retainInput:true});
    expect(await submit("What if I said: “"+frame+"”?")).toMatchObject({state:"answer"});
    expect(framedDay(framedMeeting(frame.replace("November 11","January 11"))!,"2026-12-04").automatic).toBe("");
    expect(framedDay(framedMeeting(frame.replace("November 11","December 25"))!,"2026-12-04").automatic).toBe("");
    expect(framedDay(framedMeeting(frame.replace("November 11","November 11, 2024"))!,"2026-12-04").automatic).toBe("2024-11-11");
    expect((await listRelationships()).every(p=>p.lastInteractionAt===null)).toBe(true);
  });
});

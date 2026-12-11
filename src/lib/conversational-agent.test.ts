import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { submitHomeText } from "../app/home/actions";
import { homeAttention, respondToSavedHomeOpportunity, followUpSavedHomeDismissal, listRoleUpdates, retractRoleUpdate, previousImageReceipt, saveNewImageCapture, saveNewCapture, correctOwnerObservation, getRelationship, listPersonalMoments, listRelationships, saveRelationship } from "./relationship-store";
import { createManualRelationshipRecord } from "./relationship-record";
import { framedDay, framedMeeting } from "./framed-meeting";
import { homeOpportunityToken } from "./home-opportunity-feedback";
import { dialogueInputLabel } from "./dialogue-input-label";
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
    expect((await homeAttention("User")).opportunities).toEqual([]);
    expect(await submit("What if I accepted a new role today?",ctx)).toMatchObject({state:"answer"});
    expect(await submit("I accepted a new role today.",ctx)).toMatchObject({state:"saved"});
    const person=(await getRelationship(p.id))!;
    const [notice]=(await homeAttention("User")).opportunities;
    expect(notice).toMatchObject({kind:"role-update",evidence:[{observedAt:"2026-11-11"},{observedAt:"2026-12-04"}]});
    const token=homeOpportunityToken(person,notice);
    await expect(respondToSavedHomeOpportunity(p.id,token,"done","User")).rejects.toThrow();
    const {receipt}=await respondToSavedHomeOpportunity(p.id,token,"dismiss","User");
    expect((await homeAttention("User")).opportunities).toEqual([]);
    await followUpSavedHomeDismissal(p.id,receipt!,"undo","User");
    expect((await homeAttention("User")).opportunities).toEqual([notice]);
    const source=person.sources.find(s=>s.ownerObservations?.some(i=>i.value===roleIntention))!;
    await correctOwnerObservation(p.id,source.id,source.ownerObservations![0],"I enjoy pottery.");
    expect((await homeAttention("User")).opportunities).toEqual([]);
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
  it("saves the owner's own recollection of a story as a private Moment",async()=>{
    const note = "I heard Rowan tell the story about counting echoes on one hand.";
    expect(await submit("Remember that "+note)).toMatchObject({state:"saved"});
    expect(await listPersonalMoments()).toMatchObject([{description:note,consideration:"private"}]);
    expect(await listRelationships()).toEqual([]);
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
    expect((await homeAttention("User")).opportunities).toHaveLength(0);
    expect(await submit("Who has acquisition integration experience?")).toMatchObject({state:"answer",evidence:[]});
    expect((await listRelationships()).every(p=>p.lastInteractionAt===null)).toBe(true);
  });

  it("accepts a realistic chat introduction, copied metadata, label-only turns and wrapped paragraphs",async()=>{
    const person=createManualRelationshipRecord("Sage Lark"); await saveRelationship(person);
    const text=[
      "Here’s a November 11th chat with Sage Lark.", "**Meeting Title:** Studio catch-up", "Date: Nov. 11",
      "Meeting participants: Me, Sage Lark", "## Summary", "Someone claimed a different birthday.",
      "## Transcript", "Sage Lark:", "I enjoy making", "ceramic bowls.", "",
      "My spouse’s name is River.", "Me: I am working on", "a field guide.", "",
      "My friend said:", "“I enjoy skydiving.”", "## Notes", "I love unrelated notes.",
      "Chat with meeting transcript: https://notes.granola.ai/t/fictional"
    ].join("\n");
    const id=randomUUID();
    expect(await submit(text,{submissionId:id})).toMatchObject({state:"saved",dialogue:{personId:person.id}});
    expect(await submit(text,{submissionId:id})).toMatchObject({state:"saved"});
    expect(await submit(text)).toMatchObject({state:"saved"});
    const saved=(await getRelationship(person.id))!;
    expect(saved.lastInteractionAt).toBe("2026-11-11");
    expect(saved.sources.filter(source=>source.id.startsWith("pasted:"))).toHaveLength(1);
    expect(saved.durableFacts.map(f=>f.value)).toEqual(expect.arrayContaining(["River","making ceramic bowls"]));
    expect(saved.sources.flatMap(s=>s.ownerObservations??[]).map(i=>i.value)).not.toContain("skydiving");
    expect(saved.sources.flatMap(s=>s.ownerObservations??[])).toContainEqual({kind:"Project",value:"a field guide"});
    expect(await readFile(".data/relationships.json","utf8")).not.toContain("Studio catch-up");
    for(const bad of [text.replace("Sage Lark:", "Unlabelled lead-in.\nSage Lark:"),
      text.replace("My spouse’s name is River.", "[Speaker 3] 00:17\nMy spouse’s name is River."),
      text.replace("My spouse’s name is River.", "00:17 Taylor Lane\nMy spouse’s name is River."),
      text+"\n## Transcript\nMe: Another meeting.", text.replace("## Transcript","## Transcript\nThird Voice: Hello.")]){
      expect(await submit(bad)).toMatchObject({state:"answer",retainInput:true});
    }
  });

  it("uses one explicit general update for two relevant people, with independent feedback and private Moments",async()=>{
    const people=["Iris Crane","Vera Day","Kit Fern"].map(name=>createManualRelationshipRecord(name));
    for (const person of people) await saveRelationship(person);
    for (const person of people.slice(0,2)) {
      const transcript="Here's a Nov. 13th call with "+person.personLabel+"\nMe: I’ll let you know if I accept a new role.\nThem: Thank you.";
      expect(await submit(transcript)).toMatchObject({state:"saved"});
    }
    for(const negative of ["If I accepted a new role today, who should I tell?","I might accept a new job.","I will accept the job offer tomorrow.",'“I just accepted a new position.”']) {
      await submit(negative);
      expect(await listRoleUpdates()).toEqual([]);
    }
    await submit("I have accepted the job offer.",{moments:true,considerMoment:true});
    expect(await listPersonalMoments()).toHaveLength(1);
    expect(await listRoleUpdates()).toEqual([]);
    const id=randomUUID();
    const saved=await submit("Today, I accepted a new position!",{submissionId:id});
    expect(saved).toMatchObject({state:"saved",destination:"/moments#role-update-"+id,message:expect.stringContaining("Iris Crane and Vera Day")});
    expect(await submit("Today, I accepted a new position!",{submissionId:id})).toEqual(saved);
    await submit("I’ve just accepted a new job.",{moments:true,useRoleForHome:true});
    const events=await listRoleUpdates();
    expect(events).toHaveLength(1);
    expect(events[0].matches.map(m=>m.personId).sort()).toEqual(people.slice(0,2).map(p=>p.id).sort());
    const notices=(await homeAttention("User")).opportunities;
    expect(notices).toHaveLength(2);
    for (const item of notices) expect(item.evidence[1]).toMatchObject({id,href:"/moments#role-update-"+id});
    const first=people.find(person=>person.id===notices[0].relationshipId)!;
    const token=homeOpportunityToken(first,notices[0]);
    const {receipt}=await respondToSavedHomeOpportunity(first.id,token,"dismiss","User");
    expect((await homeAttention("User")).opportunities).toEqual([notices[1]]);
    await followUpSavedHomeDismissal(first.id,receipt!,"undo","User");
    const basis=(await getRelationship(first.id))!.sources.find(s=>s.id===notices[0].evidence[0].id)!;
    await correctOwnerObservation(first.id,basis.id,basis.ownerObservations![0],"I plan to go hiking.");
    expect((await homeAttention("User")).opportunities).toEqual([notices[1]]);
    await retractRoleUpdate(id);
    expect((await homeAttention("User")).opportunities).toEqual([]);
    expect((await submit("Today, I accepted a new position!",{submissionId:id})).state).not.toBe("saved");
    expect((await listRelationships()).every(p=>p.openLoops.length===0)).toBe(true);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("recognizes ordinary starters, keeps pasted material out of history and saves an explicitly requested private note",async()=>{
    for (const [text,label] of [
      ["I'd like to add a new contact.","Add someone"],["Can you help me get ready for my next chat?","Prepare for a conversation"],
      ["Help me look for someone in my contacts","Find someone in my network"],["Please record a personal memory.","Remember something"],
    ]) {
      expect(await submit(text)).toMatchObject({state:"answer",dialogue:{awaiting:label}});
      expect(dialogueInputLabel(text)).toBe(text);
    }
    expect(await submit("Please remember that I loved the puppet show.")).toMatchObject({state:"saved"});
    expect(await listPersonalMoments()).toMatchObject([{description:"I loved the puppet show.",consideration:"private"}]);
    expect(dialogueInputLabel("When is their birthday?")).toBe("When is their birthday?");
    expect(dialogueInputLabel("When is their birthday?",{pasted:true,personQuestion:true})).toBe("When is their birthday?");
    expect(dialogueInputLabel("private caption",{photo:true})).toBe("Photo submitted");
    expect(dialogueInputLabel(frame)).toBe("Meeting transcript submitted");
  });

  it("recognizes named and conventional copied exports, holds mismatched evidence, and assigns a room without changing the copy",async()=>{
    const sage=createManualRelationshipRecord("Sage Lark"), sam=createManualRelationshipRecord("Sam Birch");
    await saveRelationship(sage); await saveRelationship(sam);
    vi.stubEnv("RELATIONSHIP_USER_LABEL","Dara Lynn");
    const metadata="Meeting Date: 2026-11-10\nParticipants: Dara Lynn, Sage Lark\nTranscript:\n";
    for (const [i,turns] of [
      "Me: Hello. Other person: My spouse’s name is Ellis.",
      "Dara Lynn: Good morning.\nSage Lark: I enjoy bookbinding.",
      "Me: How are you?\nSage Lark: My child’s name is Lee.",
    ].entries()) {
      expect(await submit(metadata.replace("11-10","11-1"+i)+turns,{contextRelationshipId:sage.id})).toMatchObject({state:"saved"});
    }
    const text=metadata+"Room West:\nI’ll let you know if I accept a new role.\n\nSpeaker 7: My spouse’s name is Ellis.";
    const reply=await submit(text);
    expect(reply).toMatchObject({state:"clarify",field:"speaker",choices:{interactionDate:"2026-11-10",relationshipId:sage.id}});
    if(reply.state!=="clarify") throw Error("Expected source mapping");
    expect(await submit(text,{choices:{...reply.choices,ownerSpeaker:"Room West"}})).toMatchObject({state:"saved"});
    expect(await submit(text,{contextRelationshipId:sam.id})).toMatchObject({state:"answer",retainInput:true});
    const conflicting="Here's a November 11th meeting with Sage Lark\n"+metadata.replace("Sage Lark","Sam Birch")+"Me: Hello.\nThem: Hello.";
    expect(await submit(conflicting)).toMatchObject({state:"answer",retainInput:true});
    expect((await getRelationship(sam.id))?.lastInteractionAt).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("holds quoted, multi-party, duplicate and conflicting identities and unexpected dates for review",async()=>{
    const people=["Rowan Vale","Rowan Vale","Lane Moss"].map(name=>createManualRelationshipRecord(name));
    for(const p of people)await saveRelationship(p);
    expect(await submit(frame)).toMatchObject({state:"clarify",field:"person"});
    expect(await submit(frame,{contextRelationshipId:people[2].id})).toMatchObject({state:"answer",retainInput:true});
    expect(await submit(frame.replace("with Rowan Vale","with Rowan Vale and Lane Moss"))).toMatchObject({state:"answer",retainInput:true});
    const anonymous="Meeting Title: Catch up\nDate: November 11, 2026\nTranscript:\nSpeaker 1: My spouse’s name is Ellis.\nSpeaker 2: Interesting.";
    expect(await submit(anonymous,{contextRelationshipId:people[0].id})).toMatchObject({state:"clarify",field:"speaker"});
    expect(await submit(frame.replace("Speaker 1:", "Before either speaker: Oh.\nSpeaker 1:"))).toMatchObject({state:"answer",retainInput:true});
    expect(await submit("“"+frame+"”")).toMatchObject({state:"answer",retainInput:true});
    expect(await submit("What if I said: “"+frame+"”?")).toMatchObject({state:"answer"});
    expect(framedDay(framedMeeting(frame.replace("November 11","January 11"))!,"2026-12-04").automatic).toBe("");
    expect(framedDay(framedMeeting(frame.replace("November 11","December 25"))!,"2026-12-04").automatic).toBe("");
    expect(framedDay(framedMeeting(frame.replace("November 11","November 11, 2024"))!,"2026-12-04").automatic).toBe("2024-11-11");
    expect((await listRelationships()).every(p=>p.lastInteractionAt===null)).toBe(true);
  });
});

describe("selected message through the ordinary manual composer",()=>{
  let dir:string;
  beforeEach(async()=>{
    dir=await mkdtemp(path.join(tmpdir(),"ra-message-"));
    process.chdir(dir);
    vi.stubEnv("NODE_ENV","development");
    vi.stubEnv("RA_DATASET_MODE","fictional");
    vi.stubEnv("RA_STORAGE_BACKEND","json");
    vi.stubEnv("OPENAI_API_KEY","fixture");
  });
  afterEach(async()=>{
    process.chdir(cwd);await rm(dir,{recursive:true,force:true});
    vi.unstubAllGlobals();vi.unstubAllEnvs();
  });
  it("reviews overlap, updates a dated plan, keeps historical support and replays without another transfer",async()=>{
    const p=createManualRelationshipRecord("Rowan Vale");
    p.sources.push({id:"pasted:earlier",source:"manual",observedAt:"2025-10-03",label:"Earlier meeting"});
    p.activeThreads.push({id:"cabin",topic:"Trip to the cabin",state:"Plans to go to the cabin next month",whyItMatters:"",nextChangeSignal:"",lastObservedAt:"2025-10-03",sourceIds:["pasted:earlier"]});
    await saveRelationship(p);
    const model=vi.fn(async(_url:unknown,options:RequestInit)=>{
      const request=JSON.parse(String(options.body));
      expect(request.store).toBe(false);
      expect(request.input).toContain("Them: I cancelled my trip to the cabin.\n  The weather changed!");
      expect(request.input).not.toMatch(/Quoted Person|WhatsApp with|token@example|09:10/);
      return new Response(JSON.stringify({output:[{content:[{type:"output_text",text:JSON.stringify({
        summary:"",durableFacts:[],relationshipContexts:[],relationshipRoles:[],tags:[],openLoops:[],completedCommitments:[],
        activeThreads:[{existingThreadId:"cabin",topic:"Trip to the cabin",state:"Cancelled the trip to the cabin",whyItMatters:"",nextChangeSignal:""}],stewardshipOpportunities:[],unknowns:[]})}]}]}));
    });
    vi.stubGlobal("fetch",model);
    const text="WhatsApp with Rowan Vale\n11/26/2025, 09:10 - Me: I am building a wind harp.\n11/26/2025, 09:11 - Rowan Vale: I cancelled my trip to the cabin.\nThe weather changed!\n11/26/2025, 09:12 - Me: Quoted Person said: token@example.test";
    const request={submissionId:randomUUID()};
    const saved=await submit(text,request);
    expect(saved).toMatchObject({state:"saved",dialogue:{personId:p.id,personLabel:p.personLabel},
      destination:"/relationships/"+p.id+"?meetingSaved=pasted%3A"+request.submissionId,
      message:expect.stringContaining("Saved WhatsApp exchange with Rowan Vale · 2025-11-26")});
    expect((await getRelationship(p.id))!.sources.filter(s=>s.messageExchange)).toHaveLength(1);
    expect(await submit(text,request)).toMatchObject({state:"saved",destination: saved.state==="saved" ? saved.destination : ""});
    expect(await submit(text)).toMatchObject({state:"saved",destination:saved.state==="saved" ? saved.destination : ""});
    const reformatted=text.replace("harp.","harp!");
    const overlap=await submit(reformatted);
    expect(overlap).toMatchObject({state:"clarify",field:"overlap"});
    expect(model).toHaveBeenCalledTimes(1);
    const who=(await getRelationship(p.id))!;
    expect(who.sources.at(-1)).toMatchObject({source:"manual",label:"Manually pasted WhatsApp exchange",messageExchange:{localTime:["09:10","09:12"]},ownerObservations:[{kind:"Project",value:"a wind harp"}]});
    const {relationshipMemory}=await import("./relationship-overview");
    expect(relationshipMemory(who,"2025-12-01").filter(r=>r.label==="Trip to the cabin").map(r=>[r.date,r.value,r.section])).toEqual([
      ["2025-11-26","Cancelled the trip to the cabin","Earlier chapters"],["2025-10-03","Plans to go to the cabin next month","Earlier chapters"]]);
    expect(await readFile(".data/relationships.json","utf8")).not.toMatch(/Quoted Person|token@example|I cancelled my/);
    if(overlap.state!=="clarify")throw Error("Expected overlap review");
    const other = createManualRelationshipRecord("Fictional Other");
    await saveRelationship(other);
    expect(await submit(text,{contextRelationshipId:other.id})).toMatchObject({state:"answer",retainInput:true});
    expect((await getRelationship(other.id))!.sources.filter(s=>s.messageExchange)).toHaveLength(0);
    expect(model).toHaveBeenCalledTimes(1);
    expect(await submit(reformatted,{choices:overlap.choices})).toMatchObject({state:"saved"});
    expect(model).toHaveBeenCalledTimes(2);
  });
});

import {afterEach,beforeEach,describe,expect,it,vi} from "vitest";
import {submitHomeText} from "../app/home/actions";
import {createManualRelationshipRecord,type InteractionExtraction,type RelationshipRecord} from "./relationship-record";
import {getRelationship,listRelationships,saveRelationship} from "./relationship-store";
import {relationshipInteractionHistory} from "./relationship-overview";

vi.mock("next/cache",()=>({revalidatePath:vi.fn()}));
vi.mock("next/navigation",()=>({redirect:vi.fn()}));

const owner="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const ids=[
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
  "33333333-3333-4333-8333-333333333333",
];
const day="2026-11-29";
const name="Fictional Rowan Taylor";
const nameOther="Fictional Avery Morgan";
const meeting=(date:string,title:string,body:string,id:string)=>"Meeting Title: "+title+"\nDate: "+date+
  "\nMeeting participants: Fictional Recorder\nTranscript:\n"+body+
  "\n\n---\n\nChat with meeting transcript: https://notes.granola.ai/t/fictional-"+id;
const texts=[
  meeting("Nov 11","Fictional planning","Me: How is the project?\n"+name+": My dog is named Juniper. The project is being designed. I'll send the initial outline.\nMe: Thanks for the update.","one"),
  meeting("Nov 25, 2026","Fictional follow-up","Me: How did the work progress? Them: The project has launched. My child likes painting. "+nameOther+" suggested a venue. Me: I will send the final report. Them: Thanks.\n"+
    "Me: That is useful context. Them: We discussed an invented project milestone.\n".repeat(600),"two"),
  meeting("Nov 4","Fictional earlier call","We discussed a project that was at the planning stage. The contact explicitly mentioned gardening. An unattributed speaker mentioned sending an old document. "+nameOther+" was mentioned in passing.","three")
];
const response=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status});
const structured=(data:unknown)=>response({output:[{content:[{type:"output_text",text:JSON.stringify(data)}]}]});

describe("three copied meeting exports through private production capture and atomic persistence",()=>{
  let document:{version:number;relationships:RelationshipRecord[];captures:unknown[];moments:unknown[];connectionJourneys:unknown[];raDatasetPurpose:string};
  let revision:number,modelCalls:number;
  let extractionFailure:boolean;
  let loseWriteReceipt:boolean;
  let personId:string;
  beforeEach(async()=>{
    vi.useFakeTimers({toFake:["Date"]});
    vi.setSystemTime(new Date("2026-11-29T20:00:00Z"));
    document={version:1,relationships:[],captures:[],moments:[],connectionJourneys:[],raDatasetPurpose:"personal"};
    revision=0;modelCalls=0;extractionFailure=false;loseWriteReceipt=false;
    for(const [k,v] of Object.entries({
      NODE_ENV:"production",CODESPACES:"true",RA_DATASET_MODE:"personal",
      RA_STORAGE_BACKEND:"supabase",RA_PERSONAL_DATA_ENABLED:"yes",
      RA_DB_OWNER_ID:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",RA_PERSONAL_DB_OWNER_ID:owner,
      RA_PERSONAL_SUPABASE_URL:"https://fictional.supabase.co",
      RA_PERSONAL_SUPABASE_SECRET_KEY:"sb_secret_personal_fixture",OPENAI_API_KEY:"fictional_key",
      RELATIONSHIP_USER_TIME_ZONE:"America/Denver",
    }))vi.stubEnv(k,v);
    vi.stubGlobal("fetch",vi.fn(async(url:string,options:RequestInit)=>{
      const payload=JSON.parse(String(options.body));
      if(url.includes(".supabase.co/rest/v1/rpc/")){
        expect(payload.p_owner_id).toBe(owner);
        if(url.endsWith("ra_store_read"))return response({revision,document});
        if(url.endsWith("ra_store_write")){
          if(payload.p_expected_revision!==revision)return response({code:"40001"},409);
          document=structuredClone(payload.p_document);revision++;
          if(loseWriteReceipt){loseWriteReceipt=false;throw Error("Synthetic lost write response");}
          return response(revision);
        }
      }
      if(url==="https://api.openai.com/v1/responses"){
        modelCalls++;
        expect(payload.store).toBe(false);
        expect(payload.text.format.name).toBe("relationship_interaction_extraction");
        expect(payload.input).toContain("Person: "+name);
        expect(payload.input).not.toContain("private unrelated note");
        const index=texts.findIndex(text=>payload.input.endsWith(text.trim()));
        expect(index).toBeGreaterThanOrEqual(0);
        if(extractionFailure)return response({},503);
        const record=document.relationships.find(person=>person.id===personId)!;
        const priorThread=record.activeThreads.find(thread=>thread.topic==="Project progress");
        const priorFact=record.durableFacts.find(fact=>fact.label==="Project status");
        if(index!==0)expect(payload.input).toContain("Juniper");
        const result:InteractionExtraction={
          summary:"Fictional meeting extraction",relationshipContexts:[],relationshipRoles:[],tags:[],
          durableFacts:[
            ...(index===0?[{existingFactId:"",category:"Personal" as const,label:"Dog's name",value:"Juniper"}]:
              index===1?[{existingFactId:"",category:"Family" as const,label:"Child's interest",value:"Painting"}]:
              [{existingFactId:"",category:"Interest" as const,label:"Hobby",value:"Gardening"}]),
            {existingFactId:priorFact?.id??"",category:"Other",label:"Project status",
              value:index===1?"Launched":index===0?"Design underway":"Planning"}
          ],
          activeThreads:[{existingThreadId:priorThread?.id??"",topic:"Project progress",
            state:index===1?"Launched":index===0?"Design underway":"Planning",
            whyItMatters:"Shared topic",nextChangeSignal:"Next update"}],
          openLoops:[{commitment:index===1?"Send final report":index===0?"Send initial outline":"Send old document",
            owner:index===0?name:"User",status:"Open"}],
          stewardshipOpportunities:[{reason:index===1?"Ask about launch":index===0?"Ask about design":"Ask about early planning",trigger:"Next conversation"}],
          unknowns:[],
        };
        return structured(result);
      }
      throw Error("Unexpected fixture request");
    }));
    const person=createManualRelationshipRecord(name);
    personId=person.id;
    await saveRelationship(person);
    const other=createManualRelationshipRecord(nameOther);
    other.unknowns=["private unrelated note"];
    await saveRelationship(other);
  });
  afterEach(()=>{vi.useRealTimers();vi.unstubAllEnvs();vi.unstubAllGlobals();});
  async function capture(i:number,submissionId=ids[i]){
    const input={text:texts[i],submissionId,contextRelationshipId:personId};
    const result=await submitHomeText(input);
    if(result.state==="clarify"){
      expect(result.field).toBe("date");
      expect(result.choices.interactionDate).toBe(i===0?"2026-11-11":"2026-11-04");
      return submitHomeText({...input,choices:result.choices});
    }
    return result;
  }
  it("retains three dated meetings, earlier personal facts, latest developments and safe retry behavior",async()=>{
    expect(texts[1].length).toBeGreaterThan(40000);
    expect(texts[1].length).toBeLessThan(80000);
    expect(await capture(0)).toMatchObject({state:"saved"});
    loseWriteReceipt=true;
    expect(await capture(1)).toMatchObject({state:"saved"});
    expect(await capture(2)).toMatchObject({state:"saved"});
    const person=(await getRelationship(personId))!;
    const before=JSON.stringify(person),priorRevision=revision;
    expect(person.sources.filter(source=>source.id.startsWith("pasted:"))).toHaveLength(3);
    expect(person.lastInteractionAt).toBe("2026-11-25");
    expect(relationshipInteractionHistory(person,[],[],day).map(entry=>entry.date)).toEqual(["2026-11-25","2026-11-11","2026-11-04"]);
    expect(person.durableFacts).toEqual(expect.arrayContaining([
      expect.objectContaining({label:"Dog's name",value:"Juniper"}),
      expect.objectContaining({label:"Child's interest",value:"Painting"}),
      expect.objectContaining({label:"Hobby",value:"Gardening"}),
      expect.objectContaining({label:"Project status",value:"Launched",lastObservedAt:"2026-11-25"}),
      expect.objectContaining({label:"Project status",value:"Planning",lastObservedAt:"2026-11-04"}),
    ]));
    expect(person.activeThreads[0]).toMatchObject({state:"Launched",lastObservedAt:"2026-11-25"});
    expect(person.openLoops.map(loop=>loop.commitment)).toEqual(["Send final report"]);
    expect(person.stewardshipOpportunities.map(item=>item.reason)).toEqual(["Ask about launch"]);
    expect(person.sources.find(source=>source.id==="pasted:"+ids[2])?.speakerAttribution).toBe("uncertain");
    expect(modelCalls).toBe(3);
    expect(JSON.stringify(document)).not.toContain("We discussed an invented project milestone.");
    expect(JSON.stringify(document)).not.toContain("notes.granola.ai");
    for(let i=0;i<3;i++)expect(await capture(i)).toMatchObject({state:"saved"});
    expect(await capture(1,"44444444-4444-4444-8444-444444444444")).toMatchObject({state:"saved"});
    expect(revision).toBe(priorRevision);
    expect(modelCalls).toBe(3);
    expect(JSON.stringify(await getRelationship(personId))).toBe(before);
    expect((await listRelationships()).find(p=>p.personLabel===nameOther)?.sources.some(s=>s.id.startsWith("pasted:"))).toBe(false);
    expect(await listRelationships()).toHaveLength(2);
    expect(document.captures).toEqual([]);
  });
  it("keeps the existing relationship intact when the next extraction fails, then saves on retry",async()=>{
    expect(await capture(0)).toMatchObject({state:"saved"});
    const before=JSON.stringify(document),priorRevision=revision;
    extractionFailure=true;
    expect(await capture(1)).toMatchObject({state:"failed",stage:"extract"});
    expect(JSON.stringify(document)).toBe(before);
    expect(revision).toBe(priorRevision);
    extractionFailure=false;
    expect(await capture(1)).toMatchObject({state:"saved"});
    expect((await getRelationship(personId))?.sources.filter(source=>source.id.startsWith("pasted:"))).toHaveLength(2);
  });
});

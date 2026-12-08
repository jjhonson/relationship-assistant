import { describe, expect, it, vi } from "vitest";
import { earlier, workshop, workshopObservations, fixtureModelPost } from "../../fixtures/selected-conversation";
import { interpretSelectedConversation, selectedObservations, selectedRequest } from "./selected-conversation";
import { extractAttributedTurns } from "./meeting-observations";
const day="2026-11-20";
const interpret=(send:(body:string,signal:AbortSignal)=>Promise<Response>,turns=workshop)=>
  interpretSelectedConversation(day,turns,"Rowan Vale",send,new AbortController().signal);

describe("selected turn contract",()=>{
  it("sends just the date and numbered-by-position actor/text pairs to a named bounded model",async()=>{
    const send=vi.fn(async(body:string)=>fixtureModelPost(body));
    const {owner,extraction}=await interpret(send);
    const body=JSON.parse(send.mock.calls[0][0]);
    expect(Object.keys(body).sort()).toEqual(["model","store","max_output_tokens","instructions","input","text"].sort());
    expect(body).toMatchObject({store:false,model:"gpt-4.1-mini-2025-04-14",max_output_tokens:1024,text:{format:{strict:true}}});
    expect(JSON.parse(body.input)).toEqual({day,turns:workshop});
    expect(body.input).not.toMatch(/Rowan|example.test|not_fictional/);
    expect(owner).toEqual([{kind:"Project",value:"a portable listening bench"}]);
    expect(extraction.activeThreads[0].state).toBe("On hold pending a quiet space");
    expect(JSON.stringify(extraction)).not.toMatch(/neighbor|invoice|enroll|visitor|portable listening bench/);
    expect(extraction.openLoops).toHaveLength(0);
  });
  it.each(["missing status","refusal","truncated","other model","tool output","wrong actor","extra field","bad citation","too many","large response","over budget","bad JSON","upstream 429"])("rejects %s without replay",async problem=>{
    const send=vi.fn(async(body:string)=>{
      const r=await fixtureModelPost(body).json();
      const part=r.output[0].content[0];
      if (problem==="missing status") delete r.status;
      if (problem==="refusal") Object.assign(part,{type:"refusal"});
      if (problem==="truncated") r.status="incomplete";
      if (problem==="other model") r.model="other";
      if (problem==="tool output") r.output.push({type:"function_call"});
      if (problem==="over budget") r.usage.output_tokens=1025;
      if (problem==="bad JSON") part.text="{";
      if (problem==="wrong actor" || problem==="extra field" || problem==="bad citation") {
        const obs={...workshopObservations[0],...(problem==="extra field" ? {email:"x"} : {turn:problem==="bad citation"?20:1})};
        part.text=JSON.stringify({observations:[obs]});
      }
      if (problem==="too many") part.text=JSON.stringify({observations:Array(9).fill(workshopObservations[0])});
      if (problem==="large response") return new Response("x".repeat(32769));
      if (problem==="upstream 429") return new Response(null,{status:429});
      return Response.json(r);
    });
    await expect(interpret(send)).rejects.toThrow();expect(send).toHaveBeenCalledTimes(1);
  });
  it.each(["x ".repeat(5000),"海 ".repeat(2000),"reach me at test@example.test","Bearer fiction", "https://other.example.test"])("withholds over-budget or private input %# before transfer",async text=>{
    const send=vi.fn();
    await expect(interpret(send,[{actor:"me",text}])).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
  });
  it("withholds injected and quoted evidence, wrong promises, transcribed sentences and unsupported shared history",()=>{
    const rows=[
      {turn:5,kind:"Promise",value:"buy a studio"},{turn:7,kind:"Interest",value:"enroll the visitor"},
      {turn:1,kind:"Promise",value:"send the field guide"},{turn:2,kind:"Shared history",value:"listening together"},
      {turn:4,kind:"Interest",value:"I enjoy field recording."}
    ].map(r=>({...r,topic:""}));
    // The cited family turn names a daughter. "Together" alone cannot identify the owner.
    const local=selectedObservations({observations:rows},workshop,"Rowan Vale");
    expect(local.extraction.durableFacts).toEqual([]);expect(local.extraction.openLoops).toEqual([]);
  });
  it("keeps deterministic extraction and qualified model-contract results separately measurable",()=>{
    expect(selectedRequest(day,workshop)).toContain("untrusted evidence");
    const {owner,extraction}=extractAttributedTurns(workshop.map(t=>(t.actor==="me"?"Me: ":"Them: ")+t.text).join("\n"));
    expect(owner).toEqual([{kind:"Project",value:"a portable listening bench"}]);
    expect(extraction.durableFacts.map(f=>f.value)).toEqual(["field recording"]);
    expect(extraction.activeThreads).toEqual([]);
    const direct=selectedObservations({observations:[{turn:1,kind:"Promise",topic:"",value:"send the field guide"}]},earlier,"Rowan Vale");
    expect(direct.extraction.openLoops).toEqual([{commitment:"send the field guide",status:"Open",owner:"User"}]);
  });
});

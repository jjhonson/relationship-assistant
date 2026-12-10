import { describe, expect, it, vi } from "vitest";
import { earlier, workshop, workshopObservations, fixtureModelPost } from "../../fixtures/selected-conversation";
import { interpretSelectedConversation, prepareSelectedRequest, selectedLimits, selectedObservations, selectedRequest } from "./selected-conversation";
import {hour,halfHour} from "../../fixtures/listening-room";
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
    expect(body).toMatchObject({store:false,model:"gpt-4.1-mini-2025-04-14",max_output_tokens:2048,text:{format:{strict:true}}});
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
      if (problem==="over budget") r.usage.output_tokens=2049;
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
  it.each(["x ".repeat(33_000),"海 ".repeat(32_000),"password = example","Bearer fiction","My passphrase is a fictional example","Authorization: Basic ZmljdGlvbg==","xoxb-demo","https://example.test/?token=sk-fictitious"])("withholds over-budget or private input %# before transfer",async text=>{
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

it.each([
  ["2026-11-24",halfHour,96,2904,20490,4352,1],
  ["2026-11-30",hour,456,10683,73617,15869,2]
] as const)("keeps the complete %s workshop within the reviewed envelope",(date,turns,n,words,bytes,tokens,omitted)=>{
  const prepared=prepareSelectedRequest(date,turns);
  expect(turns).toHaveLength(n);
  expect(new Set(turns.map(t=>t.text)).size).toBe(n);
  expect(turns.map(t=>t.text).join(" ").split(/\s+/)).toHaveLength(words);
  expect(Buffer.byteLength(prepared.body)).toBe(bytes);
  expect(prepared.tokens).toBe(tokens);
  expect(prepared.omitted).toBe(omitted);
  const transferred=JSON.parse(JSON.parse(prepared.body).input).turns;
  expect(transferred).toEqual(turns.map(t=>t.text.includes("example.test") ? {...t,text:"[contact omitted]"} : t));
  expect(transferred.at(-1)).toEqual(turns.at(-1));
  expect(prepared.body).not.toContain("example.test");
});

it("admits exactly the last local token and byte and rejects the next",()=>{
  const prepare=(text:string)=>prepareSelectedRequest(day,[{actor:"me",text}]);
  // A space followed by x adds exactly one o200k_base token in this context.
  const first=prepare("x");
  const text="x"+" x".repeat(selectedLimits.input-selectedLimits.framing-first.tokens);
  expect(prepare(text).tokens+selectedLimits.framing).toBe(selectedLimits.input);
  expect(()=>prepare(text+" x")).toThrow(/passage/);
  const word=" dolphin",room=selectedLimits.bytes-Buffer.byteLength(first.body);
  const bytes="x"+word.repeat(Math.floor(room/word.length))+".".repeat(room%word.length);
  expect(Buffer.byteLength(prepare(bytes).body)).toBe(selectedLimits.bytes);
  expect(()=>prepare(bytes+".")).toThrow(/passage/);
  const good=Array.from({length:500},()=>({actor:"me" as const,text:"Fine."}));
  expect(prepareSelectedRequest(day,good).turns.length).toBe(500);
  expect(()=>prepareSelectedRequest(day,[...good,good[0]])).toThrow(/passage/);
});

it("normalizes Unicode and escaped dialogue without moving citations and withholds contact-bearing turns as evidence",()=>{
  const input=[{actor:"me" as const,text:'I heard "港" near the café.\n The card has a backslash \\.'},
    {actor:"them" as const,text:"I might visit https://user:fiction@landing.test/walk?name=fiction if it opens."},
    {actor:"them" as const,text:"Please use élise+harbor@example.test or www.example.test."},
    {actor:"them" as const,text:"The drawing is on field.example.org/maps."}];
  const p=prepareSelectedRequest(day,input);
  expect(p.omitted).toBe(3);expect(p.turns[0].text).toBe(input[0].text.replace(/\s+/g," "));
  expect(p.body).not.toMatch(/fiction@|name=fiction|élise|example\.|landing\.test/);
  const claims={observations:[{turn:1,kind:"Interest",topic:"",value:"visiting the harbor"}]};
  expect(selectedObservations(claims,p.turns,"Rowan").extraction.durableFacts).toEqual([]);
  expect(()=>selectedObservations({observations:[{turn:1,kind:"Interest",topic:"",value:"contact omitted"}]},p.turns,"Rowan")).toThrow();
  expect(()=>prepareSelectedRequest(day,[{actor:"me",text:"Go to example.org with password = fiction"}])).toThrow(/passage/);
  // Long unbroken Unicode must reach the bounded tokenizer/byte checks even
  // when it contains no address. Do not scan every possible mailbox prefix.
  expect(()=>prepareSelectedRequest(day,[{actor:"me",text:"海".repeat(40_000)}])).toThrow(/passage/);
  expect(p.binding).not.toBe(prepareSelectedRequest("2026-11-21",input).binding);
});

it("rejects a swapped actor and omits a definite outcome attributed to Rowan's conditional closing turn",()=>{
  const row={turn:450,kind:"Tentative plan",topic:"the listening booth",value:"Booked the library room in January"};
  expect(selectedObservations({observations:[row]},hour,"Rowan").extraction.activeThreads).toEqual([]);
  expect(()=>selectedObservations({observations:[{...row,turn:455}]},hour,"Rowan")).toThrow();
});

it("rejects the actual read-aloud misattribution at turn 272 while retaining the first-person account at 275",()=>{
  const result=selectedObservations({observations:[
    {turn:272,kind:"Project update",topic:"Ferry walks",value:"Making a folding sound map of the ferry walks"},
    {turn:275,kind:"Owner project",topic:"",value:"a pocket sound map of the ferry walks"},
  ]},hour,"Rowan");
  expect(result.extraction.activeThreads).toEqual([]);
  expect(result.owner).toEqual([{kind:"Project",value:"a pocket sound map of the ferry walks"}]);
});
it("withholds a reattributed story and confidential material while keeping the other speaker’s own plan",()=>{
  const turns=[
    {actor:"them" as const,text:"I taught the route mapping class in Lisbon."},
    {actor:"me" as const,text:"I am building a folding sound map for a workshop."},
    {actor:"them" as const,text:"Correction: that was my sister, not me."},
    {actor:"them" as const,text:"Between us, I am planning a studio move."},
  ];
  const result=selectedObservations({observations:[
    {turn:0,kind:"Work experience",topic:"",value:"Taught a Lisbon mapping class"},
    {turn:1,kind:"Owner project",topic:"",value:"a folding sound map"},
    {turn:3,kind:"Tentative plan",topic:"Studio move",value:"Planning a studio move"},
  ]},turns,"Rowan");
  expect(result.extraction.durableFacts).toEqual([]);
  expect(result.extraction.activeThreads).toEqual([]);
  expect(result.owner).toEqual([{kind:"Project",value:"a folding sound map"}]);
});

it("keeps the teller of an anecdote distinct from the person who did the work",()=>{
  const claim={observations:[{turn:0,kind:"Work experience",topic:"",value:"Rebuilt bicycle wheels for a touring club"}]};
  const firsthand=[{actor:"them" as const,text:"I rebuilt bicycle wheels at the touring club after the storm."}];
  expect(selectedObservations(claim,firsthand,"Rowan").extraction.durableFacts).toHaveLength(1);
  const retold=[{actor:"them" as const,text:"I retold the story of how the touring club rebuilt bicycle wheels."}];
  expect(selectedObservations(claim,retold,"Rowan").extraction.durableFacts).toEqual([]);
});
it("aborts a stalled model response stream without retry",async()=>{
  const cancel=vi.fn(),send=vi.fn(async()=>new Response(new ReadableStream({cancel})));
  const controller=new AbortController();
  const timeout=vi.spyOn(AbortSignal,"timeout").mockImplementation(ms=>{expect(ms).toBe(60_000);return controller.signal;});
  try {
    const pending=interpret(send);
    await vi.waitFor(()=>expect(send).toHaveBeenCalledOnce());
    controller.abort();
    await expect(pending).rejects.toThrow();expect(cancel).toHaveBeenCalledOnce();expect(send).toHaveBeenCalledOnce();
  } finally {timeout.mockRestore();}
});

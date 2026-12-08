import {describe,it,expect,vi} from "vitest";
import {GranolaReader,instant,noteId} from "./reader";
import {reviewTurns,evidenceSpans,reviewedDay} from "./meeting";
import {fixtureNote,fixtureOwner,fixtureTransport} from "./fixture";
import {validGranolaLink} from "../../../scripts/store-collections.mjs";

const version=instant("2026-11-23T18:00:00Z");
function reader(transport:typeof fetch=fixtureTransport) {return new GranolaReader(fixtureOwner,"invented-secret",transport);}
async function sample() {
  const r=reader();
  return {note:await r.note(fixtureNote,version),turns:await r.transcript(fixtureNote,null)};
}
describe("Granola read contract",()=>{
  it("lists metadata only, pages on request, filters shared notes and reaches historical creation dates",async()=>{
    const fetcher=vi.fn(fixtureTransport), r=reader(fetcher);
    const first=await r.list("");
    expect(first.items).toHaveLength(2);
    expect(first.items[0].created).not.toContain("11-20");
    const second=await r.list("",[first.cursor!]);
    expect(second.items.map(n=>n.title)).toEqual(["Spring studio visit"]);
    expect((await r.list("2025-05-01")).items).toHaveLength(1);
    for (const [url,init] of fetcher.mock.calls) {
      expect(new URL(String(url)).pathname).toBe("/v1/notes");
      expect(init).toMatchObject({method:"GET",cache:"no-store",redirect:"error"});
      expect(String(url)).not.toContain("invented-secret");
    }
    expect(noteId(fixtureNote.toUpperCase())).toBe(fixtureNote);
    expect(()=>noteId("../other")).toThrow();
  });
  it("requires owned undeleted note, exact version, safe links and two-party metadata",async()=>{
    const response=await fixtureTransport("https://public-api.granola.ai/v1/notes/"+fixtureNote,{method:"GET"});
    const data=await response.json();
    for (const patch of [{owner:{email:"different@example.test"}},{deleted_at:version},{id:"not_fictional00003"},
      {updated_at:"2026-11-24T01:00:00Z"},{attendees:[{},{}]},{attendees:[...data.attendees,{}]}]) {
      await expect(reader(async()=>Response.json({...data,...patch})).note(fixtureNote,version)).rejects.toThrow();
    }
    for (const url of ["https://notes.granola.ai/d/foo?private=1","https://example.test/d/"+fixtureNote,"https://notes.granola.ai.evil.test/d/"+fixtureNote])
      expect(validGranolaLink(url)).toBe(false);
    const selected=await reader(async()=>Response.json({...data,summary_text:"ignored",private_notes_text:"unused",attachments:[{}]})).note(fixtureNote,version);
    expect(JSON.stringify(selected)).not.toMatch(/ignored|unused|attachments/);
  });
  it("uses only first-page from_time and locally enforces both ends of a partial selection",async()=>{
    const transport=vi.fn(fixtureTransport),r=reader(transport);
    const from=instant("2026-11-20T17:01:00Z"),to=instant("2026-11-20T17:03:00Z");
    const turns=await r.transcript(fixtureNote,{from,to});
    expect(turns).toHaveLength(2);
    const urls=transport.mock.calls.map(([u])=>new URL(String(u)));
    expect(urls[0].searchParams.get("from_time")).toBe(from);
    expect(urls[1].searchParams.has("from_time")).toBe(false);
    expect(turns.every(t=>t.start!>=from && t.end!<=to)).toBe(true);
  });
  it("fails closed on inconsistent pagination, oversized content or HTTP denial without leaking bodies",async()=>{
    const page=await (await fixtureTransport("https://public-api.granola.ai/v1/notes/"+fixtureNote+"/transcript",{method:"GET"})).json();
    for (const bad of [{...page,cursor:""},{...page,transcript:[]},{...page,hasMore:false},{...page,cursor:"repeated"}])
      await expect(reader(async()=>Response.json(bad)).transcript(fixtureNote,null)).rejects.toThrow();
    const tooMuch={...page,transcript:[{...page.transcript[0],text:"x".repeat(80_000)}]};
    await expect(reader(async()=>Response.json(tooMuch)).transcript(fixtureNote,null)).rejects.toThrow(/passage/);
    for (const [status,message] of [[401,"revoked"],[403,"denied"],[404,"unavailable"],[410,"deleted"],[429,"rate limit"]] as const) {
      const get=vi.fn(async()=>new Response("secret response",{status}));
      await expect(reader(get).list("")).rejects.toThrow(message);
      expect(get).toHaveBeenCalledTimes(1);
    }
  });
  it("uses actual turn dates in owner time zone and checks scheduled discrepancies",async()=>{
    const {note,turns}=await sample();
    expect(reviewTurns(note,turns,"America/Denver",null)).toMatchObject({day:"2026-11-20",needsSpeaker:false});
    const midnight=turns.map(t=>({...t,start:instant("2026-11-20T02:30:00Z"),end:instant("2026-11-20T02:30:08Z")}));
    expect(reviewTurns({...note,scheduled:null},midnight,"America/Denver",null).day).toBe("2026-11-19");
    expect(reviewTurns(note,midnight,"America/Denver",null).day).toBe("");
    const untimed=turns.map(t=>({...t,start:null,end:null}));
    expect(reviewTurns(note,untimed,"UTC",null).day).toBe("");
    expect(evidenceSpans(untimed,[])).toEqual([]);
    expect(()=>reviewedDay("","2026-02-30","2026-12-06")).toThrow();
    expect(()=>reviewedDay("2026-11-20","2026-11-21","2026-12-06")).toThrow();
  });
  it("withholds unidentified channels, conflicting names and absent invitees",async()=>{
    const {note,turns}=await sample();
    for (const bad of [turns.filter(t=>t.role==="me"),turns.map(t=>({...t,source:"microphone"})),
      turns.map(t=>({...t,name:"",label:""})),turns.map(t=>({...t,name:"Unknown visitor"}))]) {
      expect(()=>reviewTurns(note,bad,"UTC",null)).toThrow();
    }
    expect(reviewTurns(note,turns.map(t=>({...t,name:""})),"UTC",null).needsSpeaker).toBe(true);
    const facts=[{category:"Interest",label:"Interest",value:"making lanterns"}];
    expect(evidenceSpans(turns,facts)).toHaveLength(1);
    expect(evidenceSpans(turns.map(t=>({...t,end:turns.at(-1)!.end})),facts)).toHaveLength(0);
  });
});

it("distinguishes absent or invalid email, the configured owner's aliases and real groups without relaxing ownership",async()=>{
  const data=await (await fixtureTransport("https://public-api.granola.ai/v1/notes/"+fixtureNote,{method:"GET"})).json();
  const alias={email:"studio-owner@example.test",name:"Studio account"};
  const other={name:"Rowan Vale",email:"not an address"};
  const note=(patch:Record<string,unknown>)=>new GranolaReader(fixtureOwner,"fixture",
    async()=>Response.json({...data,...patch}),undefined,undefined,undefined,[alias.email]).note(fixtureNote,version);
  for (const attendees of [null,[],[data.owner],[alias],[{name:data.owner.name}]])
    expect((await note({attendees})).other).toEqual({name:"",email:""});
  expect((await note({attendees:[alias,other]})).other).toEqual({name:"Rowan Vale",email:""});
  await expect(note({owner:alias})).rejects.toThrow(/owned/);
  await expect(note({attendees:[other,{name:"Second visitor"}]})).rejects.toThrow(/Multiple/);
});

it("enforces the selected whole-read deadline across pages and cancels a stalled body",async()=>{
  const stop=new AbortController(),cancel=vi.fn();
  const timer=vi.spyOn(AbortSignal,"timeout").mockImplementation(ms=>{expect(ms).toBe(45000);return stop.signal;});
  const {selectedFixtureTransport}=await import("./fixture");
  const fetcher=vi.fn<typeof fetch>().mockImplementationOnce(selectedFixtureTransport)
    .mockImplementationOnce(async()=>new Response(new ReadableStream({cancel})));
  try {
    const reading=reader(fetcher).transcript("not_fictional00006",null,true);
    await vi.waitFor(()=>expect(fetcher).toHaveBeenCalledTimes(2));
    stop.abort();
    await expect(reading).rejects.toThrow(/timed out/);expect(cancel).toHaveBeenCalledOnce();
  } finally {timer.mockRestore();}
});

it("does not treat a continuing tenth page as a complete meeting, or enlarge the read-only reader",async()=>{
  const {selectedFixtureTransport}=await import("./fixture");
  const fetcher=vi.fn<typeof fetch>(async(u,i)=>{
    const page=await (await selectedFixtureTransport(u,i)).json();
    if (!page.hasMore) Object.assign(page,{hasMore:true,cursor:"another-page"});
    return Response.json(page);
  });
  await expect(reader(fetcher).transcript("not_fictional00006",null,true)).rejects.toThrow(/passage/);
  expect(fetcher).toHaveBeenCalledTimes(10);
  fetcher.mockClear();
  await expect(reader(fetcher).transcript("not_fictional00006",null)).rejects.toThrow(/passage/);
  expect(fetcher).toHaveBeenCalledTimes(8);
});

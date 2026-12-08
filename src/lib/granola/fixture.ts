// Synthetic, deterministic responses on the same transport boundary as the reader.
import "server-only";
export const fixtureOwner = "notetaker@example.test";
export const fixtureNote = "not_fictional00001"; // 14-character identifier
const other = {name:"Rowan Vale",email:"rowan@example.test"};
const owner = {name:"Robin Linden",email:fixtureOwner};
const notes = [
  [fixtureNote,"Workshop catch-up","2026-11-20","2026-11-23"],
  ["not_fictional00002","Earlier workshop meeting","2026-11-15","2026-11-18"],
  ["not_fictional00003","Spring studio visit","2025-04-02","2025-04-03"],
  ["not_fictional00004","Shared workspace note","2026-11-12","2026-11-13"],
] as const;
export const fixtureTransport:typeof fetch = (request,init)=>readFixture(request,init,process.env.RA_GRANOLA_IMPORT_FIXTURE==="selected-memory");
export const selectedFixtureTransport:typeof fetch = (request,init)=>readFixture(request,init,true);
async function readFixture(request:Parameters<typeof fetch>[0],init:RequestInit|undefined,memory:boolean) {
  const url=new URL(String(request));
  if (url.origin!=="https://public-api.granola.ai" || init?.method!=="GET") throw Error("Unexpected fixture request");
  const metadata = notes.map(([id,title,day,created],i)=>({id,title,object:"note",owner:i===3 ? other : owner,
    created_at:created+"T17:00:00Z",updated_at:created+"T18:00:00Z",deleted_at:null,day}));
  const parts=url.pathname.split("/").slice(3);
  if (!parts.length) {
    const before=url.searchParams.get("created_before");
    const eligible=metadata.filter(n=>!before || n.created_at.slice(0,10)<before);
    const index=url.searchParams.get("cursor")==="next" ? 2 : 0;
    const more=index+2<eligible.length;
    return Response.json({notes:eligible.slice(index,index+2),hasMore:more,cursor:more?"next":null});
  }
  const note=metadata.find(n=>n.id===parts[0]);
  if (!note) return new Response(null,{status:404});
  const incomplete=(memory || process.env.RA_GRANOLA_IMPORT_FIXTURE==="selected-import") && note.id==="not_fictional00003";
  if (parts.length===1) return Response.json({...note,...(incomplete ? {} : {attendees:[owner,other],calendar_event:{scheduled_start_time:note.day+"T17:00:00Z"}}),
    web_url:"https://notes.granola.ai/d/00000000-0000-4000-8000-000000000001"});
  if (parts.join("/")!==note.id+"/transcript") return new Response(null,{status:404});
  const utterances:ReadonlyArray<readonly [typeof owner,string]>=[
    [other,"I enjoy making lanterns."],[owner,"I plan to visit the workshop."],
    [other,"I led a community exhibit."],[owner,"I will send the catalog."],
  ] as const;
  const corpus=memory ? await import("../../../fixtures/selected-conversation") : null;
  const dialogue=corpus ? (incomplete ? corpus.sparse : note.id===fixtureNote ? corpus.workshop : corpus.earlier)
    .map(t=>[t.actor==="me" ? owner : incomplete ? {name:"Kit Finch",email:""} : other,t.text] as const) : utterances;
  const turns=dialogue.map(([who,text],i)=>({speaker:{source:who===owner?"microphone":"speaker",attribution:who===owner?"me":"them",
    name:who.name,diarization_label:who===owner?"A":"B"},text,start_time:note.day+"T17:0"+i+":00Z",end_time:note.day+"T17:0"+i+":08Z"}));
  const from=url.searchParams.get("from_time");
  const offset=url.searchParams.get("cursor");
  const start=offset ? Number(offset) : from ? turns.findIndex(t=>Date.parse(t.end_time)>Date.parse(from)) : 0;
  const page=start<0 ? [] : turns.slice(start,start+2);
  const more=start>=0 && start+2<turns.length;
  return Response.json({transcript:incomplete ? page.map(t=>({text:t.text,speaker:t.speaker})) : page,hasMore:more,cursor:more?String(start+2):null});
}

"use client";
import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import {closePilot,listPilot,previewPilot,startPilot} from "./pilot-actions";

type Listing=Extract<Awaited<ReturnType<typeof listPilot>>,{ok:true}>;
type Preview=Extract<Awaited<ReturnType<typeof previewPilot>>,{ok:true}>;
// Bypass the router's serialized server-action queue so a read can be interrupted.
function interrupt(challenge:string) {
  void fetch("/home/granola/cancel", {method:"POST",headers:{"x-granola-pilot-close":challenge},
    credentials:"same-origin",cache:"no-store",redirect:"error",keepalive:true}).catch(()=>{});
}
export default function GranolaPilot({fixture}:{fixture:boolean}) {
  const [before,setBefore]=useState(""),[listing,setListing]=useState<Listing>(),[choice,setChoice]=useState("");
  const [permit,setPermit]=useState(false),[reveal,setReveal]=useState(false),[preview,setPreview]=useState<Preview>();
  const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[ready,setReady]=useState(false);
  const generation=useRef(0), token=useRef(""), deadlineAt=useRef(0), expires=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
  function clear(message:string) {
    generation.current++;
    const current=token.current;
    token.current="";
    clearTimeout(expires.current);deadlineAt.current=0;
    setBusy(false);setListing(undefined);setPreview(undefined);setChoice("");setPermit(false);setReveal(false);setBefore("");setNotice(message);
    if (current) interrupt(current);
  }
  function deadline(until:number,limit=300_000) {
    clearTimeout(expires.current);
    deadlineAt.current=until;
    expires.current=setTimeout(()=>clear("Private preview expired."),Math.min(limit,Math.max(0,until-Date.now())));
  }
  useEffect(()=>{
    let mounted=true;
    const invalidate=()=>{generation.current++;};
    // A reload must lose the previous selection, even if pagehide could not deliver its cancellation.
    closePilot().then(()=>{if (mounted) setReady(true);}).catch(()=>{if (mounted) setNotice("Private session unavailable. Reopen this page.");});
    const hide=()=>clear("Private preview closed.");

    const resume=()=>{if (deadlineAt.current && Date.now()>=deadlineAt.current) clear("Private preview expired.");};
    document.addEventListener("visibilitychange",resume);
    window.addEventListener("pagehide",hide);

    return ()=>{
      mounted=false;invalidate();
      const current=token.current;
      if (current) interrupt(current);
      clearTimeout(expires.current);
      window.removeEventListener("pagehide",hide);document.removeEventListener("visibilitychange",resume);
    };
  },[]);
  function request(action:(n:number)=>Promise<void>) {
    if (!ready || busy) return;
    setBusy(true);setNotice("");
    const n=++generation.current;
    void action(n).catch(()=>{if (generation.current===n) clear("The private request was interrupted. This attempt ended.");})
      .finally(()=>{if (generation.current===n) setBusy(false);});
  }
  function list(more=false) {
    request(async n=>{
      if (!more) {
        const opened=await startPilot();
        if (generation.current!==n) {if (opened.ok) interrupt(opened.challenge);return;}
        if (!opened.ok) {clear(opened.message);return;}
        token.current=opened.challenge;deadline(opened.until);
      }
      const result=await listPilot(token.current,before,more ? listing?.next : "");
      if (generation.current!==n) return;
      if (!result.ok) {clear(result.message);return;}
      setListing(result);setChoice("");setPermit(false);setReveal(false);deadline(result.until);
    });
  }
  function read() {
    request(async n=>{
      const result=await previewPilot(token.current,choice,permit,reveal);
      if (generation.current!==n) return;
      if (!result.ok) {clear(result.message);return;}
      token.current="";setListing(undefined);setPreview(result);setChoice("");setPermit(false);setReveal(false);deadline(result.until,60_000);
    });
  }
  const button="rounded border border-stone-400 px-3 py-2";
  return <section aria-labelledby="pilot-title" className="mx-auto max-w-2xl space-y-4 p-4">
    <Link href="/" prefetch={false} className="underline" onClick={()=>clear("")}>Home</Link>
    <h1 id="pilot-title" className="text-2xl font-semibold">Granola read-only pilot</h1>
    <p>{fixture?"Fictional read-only rehearsal. ":"Private personal session. "}Nothing will be saved or sent for AI interpretation.</p>
    {!listing && !preview && <form className="space-y-2" onSubmit={e=>{e.preventDefault();list();}}>
      <p>Listing reads up to five note headers, including title, owner and creation date. Only owned meetings appear. One additional page is available on request.</p>
      <label className="block">Created before (optional)<input className="block rounded border p-2" type="date" value={before} onChange={e=>setBefore(e.target.value)}/></label>
      <button disabled={!ready || busy} className={button}>List meeting headers</button>
    </form>}
    {listing && <><fieldset disabled={busy} className="space-y-2"><legend>Select one owned meeting</legend>
      {!listing.items.length && <p>No eligible meetings on this page.</p>}
      {listing.items.map(item=><label className="block" key={item.handle}><input type="radio" name="meeting" checked={choice===item.handle}
        onChange={()=>{setChoice(item.handle);setPermit(false);setReveal(false);}}/> {item.title} · Created {item.created} UTC</label>)}</fieldset>
      {listing.next && <button disabled={busy} className="underline" onClick={()=>list(true)}>Next page</button>}
      {!!choice && <div className="space-y-2"><p>The next action uses this attempt to read the selected note and its complete bounded transcript.</p>
        <label className="block"><input type="checkbox" checked={permit} disabled={busy} onChange={e=>setPermit(e.target.checked)}/> I am permitted to read this professional meeting for this internal pilot.</label>
        <label className="block"><input type="checkbox" checked={reveal} disabled={busy} onChange={e=>setReveal(e.target.checked)}/> Reveal one short original excerpt to check attribution.</label>
        <button className={button} disabled={!permit || busy} onClick={read}>Read selected meeting</button></div>}
    </>}
    {preview && <div className="space-y-2" role="region" aria-label="Selected meeting preview"><h2 className="font-semibold">{preview.title}</h2>
      <p>Encounter day · {preview.day || "Uncertain"} ({preview.zone})</p><p>Matched relationship · {preview.person} ({preview.attendee})</p>
      <p>Speaker channels · {preview.ownerLabel} (microphone) and {preview.otherLabel} (speaker). {preview.uncertain?"The labels need human confirmation.":"Both names match the expected participants."}</p>
      <p>Complete available transcript · {preview.count} turns. Both timestamps are present on {preview.timed} turns. Meeting link {preview.hasLink?"available":"unavailable"}.</p>
      <p>{preview.duplicate}</p>
      {preview.excerpt && <div><p>Original excerpt · {preview.excerpt.label}{preview.excerpt.clipped?" · first 160 characters":""}</p>
        <blockquote>{preview.excerpt.text}</blockquote><button className="underline" onClick={()=>setPreview({...preview,excerpt:null})}>Hide excerpt</button></div>}
      <p>This preview clears within one minute or when you leave this page.</p></div>}
    {(busy || listing || preview) && <button className="underline" onClick={()=>clear("Private preview closed.")}>Close pilot</button>}
    {busy && <p role="status">Checking the private request…</p>}{notice && <p role="status">{notice}</p>}
  </section>;
}

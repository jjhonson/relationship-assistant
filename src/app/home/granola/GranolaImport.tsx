"use client";
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import {cancelGranola,checkGranolaEncounter,confirmGranolaPerson,leaveGranolaReview,listGranola,previewGranolaSpeakers,saveGranola,
  searchGranolaPeople,selectGranola,startGranola,type GranolaView} from "./actions";

type Listing=Extract<GranolaView,{kind:"list"}>;
const button="rounded border border-stone-400 px-3 py-2";
function interrupt(challenge:string,leave=false) {
  return fetch("/home/granola/cancel",{method:"POST",headers:{"x-granola-import-close":challenge,"x-granola-leave":leave?"yes":"no"},
    credentials:"same-origin",cache:"no-store",redirect:"error",keepalive:true});
}

function PersonChoice({handle,suggested,choose,disabled}:{handle:string;suggested:string;choose:(id:string,revision:string)=>void;disabled:boolean}) {
  const [query,setQuery]=useState(suggested),[result,setResult]=useState<Awaited<ReturnType<typeof searchGranolaPeople>>>();
  const [busy,setBusy]=useState(false);
  return <div className="space-y-2"><p>Confirm who spoke with you. Granola did not supply a unique matching email.</p>
    {suggested && <p>Possible match from the participant or speaker name · {suggested}</p>}
    <form className="flex flex-wrap items-end gap-2" onSubmit={async e=>{
      e.preventDefault();setBusy(true);
      try {setResult(await searchGranolaPeople(handle,query));} catch {setResult({ok:false,message:"Search was interrupted. Try again."});}
      finally {setBusy(false);}
    }}>
      <label>Existing relationship<input className="block rounded border p-2" maxLength={160} value={query} onChange={e=>{setQuery(e.target.value);setResult(undefined);}}/></label>
      <button className={button} disabled={disabled || busy}>Search relationships</button>
    </form>
    {result && (result.ok ? <>{result.items.length===0 && <p>No matching existing relationship.</p>}
      {result.more && <p>Showing the first 12 matches. Refine your search.</p>}
      <ul>{result.items.map(p=><li key={p.id}><button className="underline" disabled={disabled || busy} onClick={()=>choose(p.id,p.revision)}>
        Confirm {p.label}</button>{" · "}<a className="underline" href={"/relationships/"+encodeURIComponent(p.id)} target="_blank" rel="noreferrer">Inspect profile</a></li>)}</ul></> : <p role="alert">{result.message}</p>)}
  </div>;
}
function SpeakerSample({handle}:{handle:string}) {
  const [sample,setSample]=useState<Awaited<ReturnType<typeof previewGranolaSpeakers>>>();
  const [loading,setLoading]=useState(false);
  useEffect(()=>{
    if (!sample?.ok) return;
    const clear=()=>setSample(undefined);
    const resume=()=>{if (Date.now()>=sample.until) clear();};
    const timer=setTimeout(clear,Math.max(0,sample.until-Date.now()));
    document.addEventListener("visibilitychange",resume);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",resume);};
  },[sample]);
  return <div>{sample?.ok ? <><blockquote>Microphone · {sample.owner}</blockquote><blockquote>Other channel · {sample.other}</blockquote>
    <button type="button" className="underline" onClick={()=>setSample(undefined)}>Hide excerpts</button></> :
    <><button className="underline" type="button" disabled={loading} onClick={async()=>{
      setLoading(true);
      try {setSample(await previewGranolaSpeakers(handle));} catch {setSample({ok:false,message:"Speaker excerpts unavailable."});}
      finally {setLoading(false);}
    }}>Check short speaker excerpts</button>{sample && <p role="alert">{sample.message}</p>}</>}</div>;
}
export default function GranolaImport({available,fictional,modeled,person}:{person?:{id:string;label:string};available:boolean;fictional:boolean;modeled:boolean}) {
  const [view,setView]=useState<GranolaView>(),[listing,setListing]=useState<Listing>(),[selected,setSelected]=useState("");
  const [before,setBefore]=useState(""),[day,setDay]=useState(""),[from,setFrom]=useState(""),[speaker,setSpeaker]=useState(false);
  const [ready,setReady]=useState(false);
  const [notice,setNotice]=useState(""),[busy,setBusy]=useState(false),[until,setUntil]=useState(0);
  const sequence=useRef(0),token=useRef("");
  const close=useCallback((message:string,leave=false)=>{
    const order=++sequence.current;
    const current=token.current;token.current="";
    if (current) {
      const unconfirmed=()=>{if (!leave && sequence.current===order) setNotice("Closed in this browser. Server cancellation could not be confirmed. Reopen the list to check any pending save.");};
      void interrupt(current,leave).then(res=>{if (!res.ok) unconfirmed();}).catch(unconfirmed);
    }
    setView(undefined);setListing(undefined);setSelected("");setUntil(0);setBefore("");setSpeaker(false);setDay("");setFrom("");setBusy(false);setNotice(message);
  },[]);
  useEffect(()=>{
    let mounted=true;
    if (available) void cancelGranola().then(()=>{if (mounted) setReady(true);})
      .catch(()=>{if (mounted) setNotice("The private connection is unavailable. Reopen this page.");});
    const hide=()=>close("",true);
    window.addEventListener("pagehide",hide);
    return ()=>{
      mounted=false;window.removeEventListener("pagehide",hide);hide();
    };
  },[available,close]);
  const reviewUntil=view?.kind==="review" || view?.kind==="choice" || view?.kind==="permission" ? view.until : 0;
  useEffect(()=>{
    if (!until) return;
    const expiry=()=>{
      if (Date.now()>=until) close("Private session expired. List meetings again.");
      else if (reviewUntil && Date.now()>=reviewUntil) {
        sequence.current++;setView(undefined);setBusy(false);setNotice("Review expired. Review the selected meeting again.");
      }
    };
    const timer=setTimeout(expiry,Math.max(0,(reviewUntil || until)-Date.now()));
    document.addEventListener("visibilitychange",expiry);
    return ()=>{clearTimeout(timer);document.removeEventListener("visibilitychange",expiry);};
  },[until,reviewUntil,close]);
  async function run(work:(order:number)=>Promise<GranolaView>) {
    const order=++sequence.current;
    setNotice("");setBusy(true);
    try {
      const result=await work(order);
      if (order!==sequence.current) return;
      if (result.kind==="error") {setView(undefined);setNotice(result.message);return;}
      if (result.kind==="list") {setListing(result);setSelected("");setView(undefined);}
      else {setView(result);}
      setSpeaker(false);
      if (result.kind==="large") setFrom(result.suggestedStart);
      if (result.kind==="review") setDay(result.day);
    } catch {if (order===sequence.current) {setView(undefined);setNotice("Request interrupted. Review the selected meeting to check its receipt.");}}
    finally {if (order===sequence.current) setBusy(false);}
  }
  function list(more?:string) {
    void run(async order=>{
      if (!more) {
        const opened=await startGranola(person?.id);
        if (!opened.ok) return {kind:"error",message:opened.message};
        if (sequence.current!==order) {void interrupt(opened.challenge).catch(()=>{});return {kind:"error",message:"Session closed."};}
        token.current=opened.challenge;setUntil(opened.until);setListing(undefined);setSelected("");
      }
      return listGranola(before,more,token.current);
    });
  }
  function select(handle:string) {setSelected(handle);void run(()=>selectGranola(handle));}
  return <section className="mx-auto max-w-2xl space-y-4 p-4" aria-labelledby="granola-title">
    <Link href={person ? "/relationships/"+encodeURIComponent(person.id)+"?review=enrichment#enrichment" : "/"} prefetch={false} className="underline">{person ? "Back to "+person.label : "Home"}</Link>
    <h1 id="granola-title" className="text-2xl font-semibold">Import a Granola conversation</h1>
    <p>{fictional ? (modeled ? "Fictional Granola connection · Simulated model" : "Fictional Granola connection · Local interpretation") : available ? "Private Granola connection · Review selected meetings" : "Personal Granola import is disabled."}</p>
    {available && !view && <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();list();}}>
      <label>Created before (optional)<input className="block rounded border p-2" type="date" value={before} onChange={e=>setBefore(e.target.value)}/></label>
      <button className={button} disabled={!ready || busy}>List meetings</button>
    </form>}
    {listing && !view && <><p>Choose a meeting you have permission to read. Selecting it reads its metadata and bounded transcript.</p>
      {!listing.items.length && <p>No eligible owned meetings on this page. Change the date or check the next page.</p>}
      <ul className="divide-y">{listing.items.map(item=><li key={item.handle} className="py-2">
        <button disabled={busy} className="text-left underline" aria-pressed={selected===item.handle} onClick={()=>select(item.handle)}>{item.title}</button>
        <p className="text-sm">Created {item.created.slice(0,10)} UTC{item.status && " · "+item.status}{selected===item.handle && " · Selected"}</p>
      </li>)}</ul>{listing.next && <button disabled={busy} className={button} onClick={()=>list(listing.next!)}>Next page</button>}</>}
    {view?.kind==="large" && <form className="space-y-3" onSubmit={e=>{e.preventDefault();void run(()=>selectGranola(view.handle,new Date(from+"Z").toISOString()));}}>
      <p>{view.modelLimit==="private" ? "This selection contains a possible credential or private identifier." :
        view.modelLimit==="size" ? "This selection exceeds the approved model input budget." : "The complete meeting exceeded the safe import limit."}
        {" "}Choose five minutes of timed turns or skip this meeting.</p>
      <label>Passage start (UTC)<input className="block border p-2" type="datetime-local" required value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <button className={button} disabled={busy}>Read selected passage</button></form>}
    {view?.kind==="choice" && <PersonChoice key={view.handle} handle={view.handle} suggested={view.suggested} disabled={busy}
      choose={(id,revision)=>void run(()=>confirmGranolaPerson(view.handle,id,revision))}/>}
    {view?.kind==="review" && <form className="space-y-3" onSubmit={e=>{e.preventDefault();void run(()=>fictional && !modeled ?
      saveGranola(view.handle,day,speaker,true) : checkGranolaEncounter(view.handle,day,speaker));}}>
      <h2 className="font-semibold">{view.title}</h2><p>{view.partial?"Selected five-minute passage":"Complete meeting"} · {view.count} turns · {view.person}</p>
      {view.range && <p>Selected UTC interval · {view.range.from} to {view.range.to}</p>}
      {!view.needsSpeaker && <p>Speakers · You and {view.person}</p>}
      {view.day ? <p>Encounter date · {view.day}</p> : <label>Confirm encounter date {view.timedDay && "(transcript "+view.timedDay+")"} {view.scheduledDay && "(scheduled "+view.scheduledDay+")"}
        <input type="date" className="block border p-2" required value={day} onChange={e=>setDay(e.target.value)}/></label>}
      {view.needsSpeaker && <><SpeakerSample key={view.handle} handle={view.handle}/><label className="block">
        <input type="checkbox" required checked={speaker} onChange={e=>setSpeaker(e.target.checked)}/>
        {" "}I recognize {view.ownerLabel} as me and {view.otherLabel} as {view.person} in this one-to-one meeting.</label></>}
      <p>{modeled ? "Confirm the encounter to check for an earlier source." : fictional ? "Saving interprets these turns locally and keeps derived memory and a receipt." :
        "Personal interpretation and saving await approval. You can check the relationship for an earlier encounter."}</p>
      <button disabled={busy || !day || (view.needsSpeaker && !speaker)} className={button}>{fictional && !modeled?"Agree and save conversation":"Check for earlier encounter"}</button>
    </form>}
    {view?.kind==="permission" && <div className="space-y-3">
      <h2 className="font-semibold">{view.title}</h2>
      <p>{view.person} · {view.day} · {view.count} turns · {view.range ? "Selected passage" : "Complete meeting"}</p>
      {view.range && <p>Selected UTC interval · {view.range.from} to {view.range.to}</p>}
      {view.omitted>0 && <p>{view.omitted} {view.omitted===1?"turn was":"turns were"} withheld locally because of contact details. Those turns cannot supply observations.</p>}
      <p>{view.fixture ? "This rehearsal simulates" : "Allow one request to"} OpenAI {view.model} to interpret the encounter date and these two speakers’ turns.
        Save the derived observations and a source receipt to this relationship.</p>
      <p>{view.fixture ? "The rehearsal makes no external request." : "The approved allowance is 32,768 input and 2,048 output tokens. OpenAI may charge for this request. Provider retention depends on your account."}</p>
      <button type="button" className={button} disabled={busy} onClick={()=>void run(()=>saveGranola(view.handle,view.day,true,true))}>
        Interpret and save this conversation</button>
    </div>}
    {view?.kind==="saved" && <div role="status" className="space-y-2"><h2 className="font-semibold">Saved conversation with {view.person}</h2><p>Encounter date · {view.day}</p>
      {view.range && <p>Selected passage only · {view.range.from} to {view.range.to} UTC</p>}
      {view.takeaways.length ? <ul className="list-disc pl-5">{view.takeaways.map(item=><li key={item.label+item.value}>{item.label} · {item.value}</li>)}</ul> :
        <p>No further attributable takeaways were recorded.</p>}
      <Link href={view.href} className="underline">View saved source</Link>
      <p className="text-sm">These takeaways are paraphrases. Selecting this same conversation again opens its receipt.</p>
      <Link href="/" onClick={()=>close("",true)} className={button}>Done</Link></div>}
    {view?.kind==="checked" && <p role="status">{view.message}</p>}
    {view?.kind==="overlap" && <p role="status">{view.message} Skip this import to preserve the existing record.</p>}
    {notice && <p role="status">{notice}</p>}{busy && <p role="status">{view?.kind==="permission" ? "Checking the source, interpreting the selection and verifying the save…" : "Checking your selection…"} You can close this review.</p>}
    {view && <button type="button" disabled={busy} className="mr-4 underline" onClick={()=>{void run(async()=>{await leaveGranolaReview(token.current);return listing!;});}}>
      {view.kind==="saved"?"Import another conversation":"Choose another meeting"}</button>}
    {(until>0 || busy) && <button type="button" className="underline" onClick={()=>close(busy ? "Closed. If a save was in progress, check its receipt." : "Disconnected.")}>
      {view?.kind==="overlap"?"Skip import":"Close review and disconnect"}</button>}
  </section>;
}

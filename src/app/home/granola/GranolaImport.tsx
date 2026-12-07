"use client";
import Link from "next/link";
import { useRef,useState,useTransition } from "react";
import { cancelGranola,listGranola,saveGranola,selectGranola,type GranolaView } from "./actions";

export default function GranolaImport({available,fictional}:{available:boolean;fictional:boolean}) {
  const [view,setView]=useState<GranolaView>(),[before,setBefore]=useState(""),[day,setDay]=useState("");
  const [cancelNotice,setCancelNotice]=useState("");
  const [speaker,setSpeaker]=useState(false),[from,setFrom]=useState(""),[pending,start]=useTransition();
  const sequence=useRef(0);
  function run(fn:()=>Promise<GranolaView>) {
    setCancelNotice("");
    const order=++sequence.current;
    start(async()=>{
      try {
        const result=await fn();
        if (order!==sequence.current) return;
        setView(result);
        setSpeaker(false);
        if (result.kind==="large") setFrom(result.suggestedStart);
        if (result.kind==="review") setDay(result.day);
      } catch { if (order===sequence.current) setView({kind:"error",message:"The response was interrupted. Reopen the list and check the saved receipt before retrying."}); }
    });
  }
  function cancel() {
    sequence.current++;
    if (pending && view?.kind==="review") setCancelNotice("A save was already in progress. Reopen the meeting to check its receipt.");
    setView(undefined);
    start(async()=>{try {await cancelGranola();} catch {setView({kind:"error",message:"Cancellation could not be confirmed. Reopen the list."});}});
  }
  const button="rounded border border-stone-400 px-3 py-2";
  return <section className="mx-auto max-w-2xl space-y-4 p-4" aria-labelledby="granola-title">
    <Link href="/" className="underline">Home</Link>
    <h1 id="granola-title" className="text-2xl font-semibold">Import a Granola conversation</h1>
    <p>{fictional ? "Fictional Granola connection · Read-only preview" : available ? "Private Granola connection · Read only" : "Personal connection disabled pending source-removal and retention review."}</p>
    {available && (!view || view.kind==="list" || view.kind==="error") && <form className="flex flex-wrap items-end gap-3" onSubmit={e=>{e.preventDefault();run(()=>listGranola(before));}}>
      <label>Created before (optional)<input className="block rounded border p-2" type="date" value={before} onChange={e=>setBefore(e.target.value)}/></label>
      <button className={button} disabled={pending}>List meetings</button>
    </form>}
    {view?.kind==="list" && <><p>Choosing a meeting reads its metadata and transcript from Granola for relationship understanding. Interpretation requires a separate save.</p>
      {view.items.length===0 && <p>No eligible owned meetings on this page.</p>}
      <ul className="divide-y">{view.items.map(item=><li key={item.handle} className="py-2">
        <button disabled={pending} className="text-left underline" onClick={()=>run(()=>selectGranola(item.handle))}>{item.title}</button>
        <p className="text-sm">Created {item.created.slice(0,10)} UTC{item.status && " · "+item.status}</p>
      </li>)}</ul>{view.next && <button disabled={pending} className={button} onClick={()=>run(()=>listGranola(before,view.next!))}>Next page</button>}</>}
    {view?.kind==="large" && <form className="space-y-3" onSubmit={e=>{e.preventDefault();run(()=>selectGranola(view.handle,new Date(from+"Z").toISOString()));}}>
      <p>The complete meeting exceeded the safe import limit. Choose five minutes of timed turns.</p>
      <label>Passage start (UTC)<input className="block border p-2" type="datetime-local" required value={from} onChange={e=>setFrom(e.target.value)}/></label>
      <button className={button} disabled={pending}>Read selected passage</button></form>}
    {view?.kind==="review" && <form className="space-y-3" onSubmit={e=>{e.preventDefault();run(()=>saveGranola(view.handle,day,speaker,true));}}>
      <h2 className="font-semibold">{view.title}</h2><p>{view.partial?"Selected five-minute passage":"Complete meeting"} · {view.count} turns · {view.person}</p>
      {view.range && <p>Selected UTC interval · {view.range.from} to {view.range.to}</p>}
      {!view.needsSpeaker && <p>Speakers · You and {view.person}</p>}
      {view.day ? <p>Encounter date · {view.day}</p> : <label>Confirm encounter date {view.timedDay && "(transcript "+view.timedDay+")"} {view.scheduledDay && "(scheduled "+view.scheduledDay+")"}
        <input type="date" className="block border p-2" required value={day} onChange={e=>setDay(e.target.value)}/></label>}
      {view.needsSpeaker && <label className="block"><input type="checkbox" required checked={speaker} onChange={e=>setSpeaker(e.target.checked)}/>
        {" "}I recognize {view.ownerLabel} as me and {view.otherLabel} as {view.person} in this one-to-one meeting.</label>}
      <p>{fictional ? "This fictional preview interprets locally. " : ""}In personal use, this action authorizes sending the selected transcript to the configured OpenAI interpreter with storage disabled. Relationship Agent saves derived memories, dates and a source receipt. The transcript is discarded.</p>
      <button disabled={pending || !day || (view.needsSpeaker && !speaker)} className={button}>Agree and save conversation</button>
    </form>}
    {view?.kind==="saved" && <div role="status" className="space-y-2"><h2 className="font-semibold">Saved conversation with {view.person}</h2>
      {view.takeaways.length ? <ul className="list-disc pl-5">{view.takeaways.map(item=><li key={item.label+item.value}>{item.label} · {item.value}</li>)}</ul> :
        <p>No further attributable takeaways were recorded.</p>}
      <Link href={view.href} className="underline">View saved source</Link></div>}
    {view?.kind==="overlap" && <p role="status">{view.message} A separate source association needs review. Skip this import to preserve the existing record.</p>}
    {view?.kind==="error" && <p role="alert">{view.message}</p>}
    {cancelNotice && <p role="status">{cancelNotice}</p>}
    {pending && <p role="status">Working…</p>}
    {view?.kind==="review" && <button type="button" disabled={pending} className="mr-4 underline" onClick={()=>run(()=>listGranola(before))}>Choose another meeting</button>}
    {(view || pending) && <button type="button" className="underline" onClick={cancel}>{view?.kind==="overlap"?"Skip import":"Close review and disconnect"}</button>}
  </section>;
}

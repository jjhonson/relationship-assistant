"use client";

import {useState,useTransition} from "react";
import {reviewRemoval,cancelRemoval,confirmRemoval} from "./removal-actions";

export default function RemoveMeeting({personId,sourceId}:{personId:string;sourceId:string}) {
  const [selection,setSelection]=useState<Extract<Awaited<ReturnType<typeof reviewRemoval>>,{ok:true}>>();
  const [notice,setNotice]=useState("");
  const [pending,start]=useTransition();
  const run=(action:()=>Promise<void>)=>start(async()=>{
    setNotice("");
    try {await action();} catch {setSelection(undefined);setNotice("The response was interrupted. Reopen the person's history to check.");}
  });
  if (!selection) return <div><button disabled={pending} className="underline" onClick={()=>run(async()=>{
    const result=await reviewRemoval(personId,sourceId);
    if (result.ok) setSelection(result); else setNotice(result.message);
  })}>Review local removal</button>{notice && <p role="status">{notice}</p>}</div>;
  const {review,handle}=selection;
  return <section className="space-y-3 rounded border p-3" aria-label="Review local removal">
    <h3 className="font-semibold">Remove saved Granola meeting?</h3>
    <p>{review.person} · {review.day}</p>
    <p>This removes the meeting receipt, its evidence link and these dated observations from Relationship Agent.</p>
    {!!review.removed.length && <ul className="list-disc pl-5">{review.removed.map((v,i)=><li key={i}>{v}</li>)}</ul>}
    {review.kept.length>0 && <div>Retained independently<ul className="list-disc pl-5">{review.kept.map((v,i)=><li key={i}>{v}</li>)}</ul></div>}
    {review.uncertain.map(v=><p key={v}>Fulfillment becomes unknown for “{v}”. It stays out of active reminders.</p>)}
    {review.affectedJournals>0 && <p>Linked journals keep their reported events and receive a neutral subject.</p>}
    <p>Remaining last contact · {review.contactDay ?? "Unknown"}. Other independent observations and corrections stay on the profile.</p>
    <p>Your original in Granola and earlier encrypted backups keep their copies. Open app tabs refresh. You can deliberately select and import the meeting again.</p>
    <button className="mr-4 rounded border px-3 py-2" disabled={pending} onClick={()=>run(async()=>{
      const result=await confirmRemoval(handle);
      setSelection(undefined);
      if (!result.ok) {setNotice(result.message);return;}
      if (typeof BroadcastChannel!=="undefined") {
        const channel=new BroadcastChannel("ra-local-memory-change");channel.postMessage("refresh");channel.close();
      }
      window.location.replace("/relationships/"+encodeURIComponent(result.personId));
    })}>Confirm local removal</button>
    <button disabled={pending} className="underline" onClick={()=>run(async()=>{
      await cancelRemoval(handle);setSelection(undefined);setNotice("Removal cancelled.");
    })}>Keep meeting</button>
  </section>;
}

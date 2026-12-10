"use client";

import { useState,useTransition } from "react";
import { cancelFictionalMail,importFictionalMail,reviewFictionalMail } from "./fixture-actions";
export default function FictionalMailPanel({id,label}:{id:string;label:string}) {
  const [review,setReview]=useState<Awaited<ReturnType<typeof reviewFictionalMail>>>();
  const [notice,setNotice]=useState(""),[busy,start]=useTransition();
  function act(fn:()=>Promise<void>) {
    setNotice("");
    start(async()=>{try{await fn();}catch{setReview(undefined);setNotice("Check saved sources and review again. The operation could not be confirmed.");}});
  }
  return <section className="ra-tile p-4 space-y-3"><h2>Review correspondence with {label}</h2>
    {!review ? <form className="grid gap-2" action={form=>act(async()=>{
      setReview(await reviewFictionalMail(id,form.getAll("account").map(String),String(form.get("failure")),form.get("identity")==="on"));
    })}><fieldset><legend>Fictional connected accounts</legend>{["studio@example.test","archive@example.test"].map(a=>
      <label className="block" key={a}><input name="account" value={a} type="checkbox" defaultChecked/> {a}</label>)}</fieldset>
      <label>Archive account <select name="failure"><option value="">Connected</option><option value="archive@example.test">Simulate expired access</option></select></label>
      <label><input type="checkbox" required name="identity"/> I confirm rowan@example.test belongs to {label}.</label>
      <button className="underline justify-self-start" disabled={busy}>Review up to 40 headers across selected accounts</button>
    </form> : <form className="grid gap-2" action={form=>act(async()=>{
      const result=await importFictionalMail(id,review.handle,form.getAll("message").map(String),form.get("body")==="on",form.get("model")==="on");
      setReview(undefined);setNotice(result.saved+" messages saved · "+result.held+" held. Open a receipt below to inspect its evidence.");
    })}>{review.accounts.map(a=><p key={a.address}>{a.address} · {a.coverage==="unavailable"?"access unavailable; correspondence unknown":a.scanned+" headers in "+a.coverage}</p>)}
      <p>Suggested recent and historical messages. Only headers have been reviewed.</p>
      {review.held.length>0 && <details><summary>Possible copies held for review ({review.held.length})</summary>
        {review.held.map(h=><p key={h.account+h.messageId}>{h.account} · {h.messageId}</p>)}</details>}
      {review.rows.map(r=><label key={r.key}><input type="checkbox" name="message" value={r.key} defaultChecked/> {r.subject} · {r.day} · {r.direction} · {r.account} / {r.id}</label>)}
      {!!review.rows.length && <><label><input type="checkbox" name="body" required/> Read only the checked fictional messages.</label>
        <label><input type="checkbox" name="model" required/> Allow simulated interpretation and save derived memory with account-specific receipts.</label>
        <button disabled={busy} className="underline justify-self-start">Import selected messages</button></>}
      <button type="button" disabled={busy} className="underline justify-self-start" onClick={()=>act(async()=>{await cancelFictionalMail();setReview(undefined);})}>Cancel review</button>
    </form>}<p role="status">{notice}</p>
  </section>;
}

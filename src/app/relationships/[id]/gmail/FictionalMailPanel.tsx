"use client";

import Link from "next/link";
import { useState,useTransition } from "react";
import { cancelFictionalMail,prepareFictionalMail,keepFictionalMail,revokeFictionalMailbox,reviewFictionalMail } from "./fixture-actions";
export default function FictionalMailPanel({id,label,remembered}:{id:string;label:string;remembered:{id:string;label:string;value:string;source:string;day:string;href:string}[]}) {
  const [review,setReview]=useState<Awaited<ReturnType<typeof reviewFictionalMail>>>();
  const [proposal,setProposal]=useState<Awaited<ReturnType<typeof prepareFictionalMail>>>();
  const [notice,setNotice]=useState(""),[busy,start]=useTransition();
  function act(fn:()=>Promise<void>) {
    setNotice("");
    start(async()=>{try{await fn();}catch{setReview(undefined);setProposal(undefined);setNotice("Check saved sources and review again. The operation could not be confirmed.");}});
  }
  return <section className="ra-tile p-4 space-y-3"><h2>{proposal ? "Here’s what I found" : "Review correspondence with "+label}</h2>
    {proposal && review ? <form className="grid gap-3" action={form=>act(async()=>{
      const keys=form.getAll("keep").map(String);
      const changes=proposal.rows.flatMap((row,r)=>keys.includes(row.key)?row.facts.flatMap((fact,index)=>{
        const wording=String(form.get("word-"+r+"-"+index)??"").trim();
        return !form.has("claim-"+r+"-"+index) ? [{key:row.key,index,wording:null as string|null}] :
          wording && wording!==fact ? [{key:row.key,index,wording}] : [];
      }):[]);
      const saved=await keepFictionalMail(id,review.handle,keys,changes,String(form.get("context")??""));
      setProposal(undefined);setReview(undefined);setNotice(saved+" messages saved. Open a receipt below to inspect its evidence.");
    })}><h3 className="font-semibold">Proposed additions</h3>
      <p>Choose what to keep about {label}. Corrected wording is saved as your own note alongside the dated source.</p>
      {proposal.rows.map((row,r)=><fieldset className="ra-pane" key={row.key}><legend><label>
        <input type="checkbox" defaultChecked name="keep" value={row.key}/> {row.subject}</label></legend>
        <p className="ra-caption">{row.day} · {row.account}</p>
        {row.facts.map((fact,index)=><div key={index} className="mt-2">
          <label><input type="checkbox" defaultChecked name={"claim-"+r+"-"+index}/> {fact}</label>
          <details><summary>Correct wording</summary><label>Your correction <input className="border rounded p-2 w-full" maxLength={500} name={"word-"+r+"-"+index}/></label></details>
        </div>)}
        {!row.facts.length && <p>Source receipt only.</p>}</fieldset>)}
      {remembered.length>0 && <details><summary>Already remembered from conversations</summary>
        {remembered.map(item=><p key={item.id}><b>{item.label}</b> · {item.value} <Link className="ra-inline-link" href={item.href} target="_blank" rel="noopener noreferrer" title="Open saved source in a new tab">{item.source} · {item.day}</Link></p>)}</details>}
      <details><summary>Add your own context</summary><label>Your note about {label}<textarea className="border rounded p-2 block w-full" name="context" rows={2} maxLength={500}/></label></details>
      {proposal.held > 0 && <p>{proposal.held} messages held for review.</p>}
      {!!proposal.rows.length && <button disabled={busy} className="ra-primary-button">Keep selected additions</button>}
      <button type="button" disabled={busy} onClick={()=>act(async()=>{await cancelFictionalMail();setReview(undefined);setProposal(undefined);})}>Discard review</button>
      <details><summary>Fictional account controls</summary>{review.accounts.map(a=><button key={a.address} type="button" className="block underline" disabled={busy} onClick={()=>act(async()=>{await revokeFictionalMailbox(review.handle,a.address);setNotice("Permission withdrawn for "+a.address);})}>Revoke {a.address}</button>)}</details>
    </form> : !review ? <form className="grid gap-2" action={form=>act(async()=>{
      setReview(await reviewFictionalMail(id,form.getAll("account").map(String),String(form.get("failure")),form.get("identity")==="on"));
    })}><fieldset><legend>Fictional connected accounts</legend>{["studio@example.test","archive@example.test"].map(a=>
      <label className="block" key={a}><input name="account" value={a} type="checkbox" defaultChecked/> {a}</label>)}</fieldset>
      <label>Archive account <select name="failure"><option value="">Connected</option><option value="archive@example.test">Simulate expired access</option></select></label>
      <label><input type="checkbox" required name="identity"/> I confirm rowan@example.test belongs to {label}.</label>
      <button className="underline justify-self-start" disabled={busy}>Review up to 40 headers across selected accounts</button>
    </form> : <form className="grid gap-2" action={form=>act(async()=>{
      const result=await prepareFictionalMail(id,review.handle,form.getAll("message").map(String),form.get("body")==="on",form.get("model")==="on");
      setProposal(result);
    })}>{review.accounts.map(a=><p key={a.address}>{a.address} · {a.coverage==="unavailable"?"access unavailable; correspondence unknown":a.scanned+" headers in "+a.coverage}</p>)}
      <p>Suggested recent and historical messages. Only headers have been reviewed.</p>
      {review.held.length>0 && <details><summary>Possible copies held for review ({review.held.length})</summary>
        {review.held.map(h=><p key={h.account+h.messageId}>{h.account} · {h.messageId}</p>)}</details>}
      {review.rows.map(r=><label key={r.key}><input type="checkbox" name="message" value={r.key} defaultChecked/> {r.subject} · {r.day} · {r.direction} · {r.account} / {r.id}</label>)}
      {!!review.rows.length && <><label><input type="checkbox" name="body" required/> Read only the checked fictional messages.</label>
        <label><input type="checkbox" name="model" required/> Allow simulated interpretation for a proposed addition review.</label>
        <button disabled={busy} className="underline justify-self-start">Review proposed additions</button></>}
      <button type="button" disabled={busy} className="underline justify-self-start" onClick={()=>act(async()=>{await cancelFictionalMail();setReview(undefined);})}>Cancel review</button>
    </form>}<p role="status">{notice}</p>
  </section>;
}

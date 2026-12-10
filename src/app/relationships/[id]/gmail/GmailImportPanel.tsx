"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { findPersonGmailAddresses, preparePersonGmailReview, importPersonGmailReview, cancelPersonGmailReview } from "./actions";
import type { GmailAliasSuggestion, GmailPlanResult, GmailImportResult } from "./gmail-import-types";

const button = "rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm font-medium text-stone-800 hover:bg-stone-50 disabled:opacity-50";
const primary = "rounded-lg bg-stone-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50";
function addresses(text: string) { return [...new Set(text.split(/[\s,;]+/).map(value=>value.trim().toLowerCase()).filter(Boolean))]; }
function countLabel(n:number,singular:string){return n+" "+singular+(n===1?"":"s");}

export default function GmailImportPanel({ personId, personLabel, initialAddresses, modelReady, modelName }: {
  personId:string;personLabel:string;initialAddresses:string[];modelReady:boolean;modelName:string;
}) {
  const router=useRouter();
  const [text,setText]=useState(initialAddresses.join("\n"));
  const [aliases,setAliases]=useState<GmailAliasSuggestion[]|null>(null);
  const [aliasPartial,setAliasPartial]=useState(false);
  const [plan,setPlan]=useState<GmailPlanResult|null>(null);
  const [receipt,setReceipt]=useState<GmailImportResult|null>(null);
  const [error,setError]=useState("");
  const [pending,begin]=useTransition();
  const review=plan?.kind==="review"?plan.review:null;
  const selected=addresses(text);

  // The search action itself is explicit metadata-only authorization. Do not
  // run from mount/navigation, prefetch, an effect or mere address editing.
  function find(confirmedAddresses=selected){
    if(pending||review||confirmedAddresses.length>5)return;
    setError("");setPlan(null);setReceipt(null);setAliases(null);
    begin(async()=>{
      try{
        if(confirmedAddresses.length){
          // The visible addresses immediately precede this affirmative action.
          setPlan(await preparePersonGmailReview(personId,confirmedAddresses,true));
        }else{
          const found=await findPersonGmailAddresses(personId,true);
          if(found.kind==="error")setError(found.message);
          else{setAliases(found.suggestions);setAliasPartial(found.partial);}
        }
      }catch{setError("The Gmail search did not complete.");}
    });
  }
  function cancel(){
    if(!review)return;
    const token=review.token;setPlan(null);
    begin(async()=>{try{await cancelPersonGmailReview(personId,token);}catch{}});
  }
  function run(){
    if(!review||!modelReady||pending)return;
    const token=review.token;
    setError("");setReceipt(null);setPlan(null);
    begin(async()=>{
      try{
        // The button is a single affirmative request after both purposes and
        // costs have been disclosed. Server still verifies BOTH permissions,
        // exact one-use selection, session, person, scope and activation.
        setReceipt(await importPersonGmailReview(personId,token,true,true));
        router.refresh();
      }catch{setError("Import completion could not be confirmed. Check saved memory before retrying.");}
    });
  }

  return (
    <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-5">
      {!review&&<div className="space-y-3">
        <h2 className="font-semibold text-stone-900">Find correspondence</h2>
        <p className="text-sm">This search covers the connected mailbox. To review another account, finish this import, disconnect, and choose the other account.</p>
        <label className="block text-sm text-stone-700">Email addresses for {personLabel}
          <textarea rows={selected.length>1?3:1} value={text} disabled={pending} onChange={event=>{setText(event.target.value);setPlan(null);}}
            placeholder="Optional, if you know their email" className="mt-1 block w-full rounded-lg border border-stone-300 p-2 text-sm" />
        </label>
        <p className="text-xs leading-relaxed text-stone-600">
          {selected.length?"Confirm these addresses belong to this person and search up to 40 matching Gmail headers.":"Search up to 24 Gmail headers by this person's name to suggest email addresses."} No email bodies, AI processing or memory changes.
        </p>
        <button type="button" onClick={()=>find()} disabled={pending||selected.length>5} className={primary}>
          {selected.length?"Confirm addresses and find emails":"Find correspondence"}
        </button>
        {selected.length>5&&<p className="text-xs text-amber-900">Select no more than five addresses.</p>}
        {aliases&&<div className="space-y-2 border-t border-stone-100 pt-3">
          <p className="text-sm text-stone-600">{aliases.length?"Choose the correct address to search its message headers.":"No address candidates in this sample. Enter a known address."}{aliasPartial?" Coverage is partial.":""}</p>
          {aliases.map(alias=><button type="button" key={alias.address} disabled={pending}
            onClick={()=>{setText(alias.address);find([alias.address]);}} className={button+" mr-2 max-w-full break-all text-left"}>
            {alias.displayName?alias.displayName+" · ":""}{alias.address}
          </button>)}
        </div>}
      </div>}
      {error&&<p role="alert" className="text-sm text-amber-900">{error}</p>}
      {plan?.kind==="error"&&<p role="alert" className="text-sm text-amber-900">{plan.message}</p>}
      {plan?.kind==="empty"&&<div role="status" className="text-sm text-stone-700">
        No eligible new messages in this sample. {plan.scanned} headers examined, {plan.previouslyImported} already imported, {plan.reviewNeeded} held for possible overlap or conflict, {plan.excluded} excluded.
        {plan.moreAvailable&&" Coverage is partial."}
      </div>}
      {review&&<div className="space-y-3">
        <h2 className="font-semibold">Review {countLabel(review.messages.length,"email")}</h2>
        <p className="break-all text-sm text-stone-600">Mailbox: {review.mailbox}<br/>To or from: {review.addresses.join(", ")}</p>
        <p className="text-xs text-stone-500">{review.scanned} headers examined · {review.previouslyImported} already imported · {review.reviewNeeded} held for possible overlap or conflict · {review.excluded} excluded. {review.moreAvailable?"More may be available. ":""}Selection uses recent activity and historical exchanges visible in this sample. Headers alone cannot establish their substance.</p>
        <ul className="divide-y divide-stone-100 text-sm">{review.messages.map(message=><li key={message.messageId} className="grid grid-cols-[1fr_auto] gap-x-3 py-2"><strong className="col-span-2 break-words">{message.subject || "Untitled conversation"}</strong><span>{message.direction==="sent"?"Sent":"Received"}</span><span>{message.day}</span><details><summary>Message ID</summary>{message.messageId}</details></li>)}</ul>
        <p className="text-sm leading-relaxed text-stone-700">Relationship Agent will read these selected Gmail messages and send minimized text and attribution to OpenAI ({modelName}) to extract relationship memory. Only structured observations and their sources are saved here, not the full emails. The app also checks locally whether the sender reports fulfilling a specific earlier commitment. Your confirmed commitments and conflicting manually entered facts are protected.</p>
        <p className="text-xs leading-relaxed text-stone-600">Import authorizes both email access and AI processing, including up to {countLabel(review.messages.length,"paid API request")}. Data sharing for model training must remain off. OpenAI response storage is disabled; standard abuse-monitoring retention may last up to 30 days, subject to account controls and provider exceptions.</p>
        <details className="text-xs leading-relaxed text-stone-500">
          <summary className="cursor-pointer">Import limits and privacy</summary>
          <p className="mt-2">Only these individual plain-text messages, up to 12,000 characters each and 45,000 total; no group threads or attachment endpoints. At most 5,000 output tokens per model request. The exact review expires after ten minutes; search again if it expires. Manage saved sources on this person&apos;s Gmail page. No data is used for training unless you separately opt into sharing, which must be disabled for this feature.</p>
        </details>
        {!modelReady&&<p className="text-sm text-amber-900">Live AI processing has not been enabled.</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" className={primary} onClick={run} disabled={pending||!modelReady}>Agree and import {countLabel(review.messages.length,"email")}</button>
          <button type="button" className={button} disabled={pending} onClick={cancel}>Cancel</button>
        </div>
      </div>}
      {receipt?.kind==="error"&&<p role="alert" className="text-sm text-amber-900">{receipt.message}</p>}
      {receipt?.kind==="complete"&&<div role="status" className="space-y-2 border-t border-stone-200 pt-4 text-sm">
        <h2 className="font-semibold">{countLabel(receipt.saved,"email")} saved</h2>
        <p>{receipt.duplicate} already imported · {receipt.reviewNeeded} held for review · {receipt.skippedContent} unsupported or changed content · {receipt.deferredFacts} conflicting facts retained separately.</p>
        {(receipt.unconfirmed>0||receipt.notAttempted>0)&&<p className="text-amber-900">{receipt.unconfirmed} save outcomes unconfirmed; {receipt.notAttempted} not attempted. Check the record before searching again.</p>}
        <Link href={"/relationships/"+encodeURIComponent(personId)} className="font-medium underline underline-offset-4">View updated relationship</Link>
      </div>}
      {pending&&<p role="status" className="text-xs text-stone-500">Working on your requested operation…</p>}
    </section>
  );
}

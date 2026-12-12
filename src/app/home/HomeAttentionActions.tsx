"use client";

import ConnectionPeople from "../ConnectionPeople";
import type {ConnectionPerson} from "@/lib/connection-group";
import InterfaceIcon from "../InterfaceIcon";
import { respondToPlan } from "./plan-actions";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { respondToHomeOpportunity, followUpHomeDismissal } from "./opportunity-actions";
import type { HomeDismissalReceipt, HomeDismissalFollowup } from "@/lib/home-opportunity-feedback";

type AttentionItem = {
  personId:string; personLabel:string; token:string; kind:"commitment"|"cadence"|"role-update"|"plan-connection"|"birthday";
  people?:ConnectionPerson[];topic:string; reason:string; sources:{id:string;label:string;href:string}[];
};
type Receipt = {personId:string;personLabel:string;value:HomeDismissalReceipt};

function Explanation({item}:{item:AttentionItem}) {
  const id=useId();
  const root=useRef<HTMLDivElement>(null);
  const trigger=useRef<HTMLButtonElement>(null);
  const [hovered,setHovered]=useState(false);
  const [focused,setFocused]=useState(false);
  const [pinned,setPinned]=useState(false);
  const [closed,setClosed]=useState(false);
  const open=!closed&&(hovered||focused||pinned);
  useEffect(()=>{
    if (!open) return;
    const outside=(event:PointerEvent)=>{
      if (event.target instanceof Node && !root.current?.contains(event.target)) {
        setPinned(false);setClosed(true);
      }
    };
    const escape=(event:KeyboardEvent)=>{
      if(event.key!=="Escape")return;
      // Hover-only help must close without moving the user's keyboard focus.
      if(root.current?.contains(document.activeElement)){
        event.preventDefault();event.stopPropagation();
        trigger.current?.focus({preventScroll:true});
      }
      setPinned(false);setClosed(true);
    };
    document.addEventListener("pointerdown",outside);
    document.addEventListener("keydown",escape);
    return ()=>{
      document.removeEventListener("pointerdown",outside);
      document.removeEventListener("keydown",escape);
    };
  },[open]);
  return (
    <div ref={root} className="ra-attention-help"
      onPointerEnter={event=>{if(event.pointerType==="mouse"){setHovered(true);setClosed(false);}}}
      onPointerLeave={event=>{if(event.pointerType==="mouse")setHovered(false);}}
      onFocusCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget)){setFocused(true);setClosed(false);}}}
      onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget)){setFocused(false);setPinned(false);}}}>
      <button ref={trigger} type="button" className="ra-attention-icon" aria-label={"Why this came to mind for "+item.personLabel}
        aria-expanded={open} aria-controls={id} onClick={()=>{if(pinned){setPinned(false);setClosed(true);}else{setPinned(true);setClosed(false);}}}>
        <span aria-hidden="true" className="ra-attention-question">?</span>
      </button>
      <div id={id} hidden={!open} role="region" aria-label="Why this came to mind" className="ra-attention-explanation">
        <p>{item.reason}</p>
        {item.sources.length>0&&<ul className="mt-2 space-y-1">
          {item.sources.map(source=><li key={source.id}><Link className="ra-inline-link underline" href={source.href}>{source.label}</Link></li>)}
        </ul>}
      </div>
    </div>
  );
}

export default function HomeAttentionSection({items,showQuiet}:{items:AttentionItem[];showQuiet:boolean}) {
  const router=useRouter();
  const [pending,start]=useTransition();
  const [receipt,setReceipt]=useState<Receipt|null>(null);
  const [notice,setNotice]=useState("");
  const [message,setMessage]=useState("");
  const inFlight=useRef(false);
  const receiptRegion=useRef<HTMLDivElement>(null);
  // Keep the acknowledgment outside the replaced list, so refresh cannot
  // unmount it before the optional feedback action is available.
  useEffect(()=>{if(receipt)receiptRegion.current?.focus({preventScroll:true});},[receipt]);

  function respond(item:AttentionItem,decision:"done"|"dismiss") {
    if(inFlight.current) return;
    inFlight.current=true;setMessage("");setNotice("");
    start(async()=>{
      try {
        const result=await respondToHomeOpportunity(item.personId,item.token,decision);
        if(!result.ok){setMessage(result.message);return;}
        if(decision==="dismiss"&&result.receipt) {
          setReceipt({personId:item.personId,personLabel:item.personLabel,value:result.receipt});
        } else {
          setReceipt(null);
          setNotice(decision==="done"?"Completion recorded.":"Dismissed.");
        }
        router.refresh();
      } catch {
        setMessage("The response could not be confirmed. Refresh Home before trying again.");
      } finally {inFlight.current=false;}
    });
  }
  function followup(decision:HomeDismissalFollowup) {
    if(!receipt||inFlight.current)return;
    const current=receipt;
    inFlight.current=true;setMessage("");setNotice("");
    start(async()=>{
      try {
        const result=await followUpHomeDismissal(current.personId,current.value,decision);
        if(!result.ok){setMessage(result.message);return;}
        setReceipt(null);
        setNotice(decision==="undo"?"Dismissal undone.":decision==="not-important"?"Importance feedback recorded.":"Incorrect commitment corrected.");
        router.refresh();
      } catch {
        setMessage("The feedback could not be confirmed. Refresh Home before trying again.");
      } finally {inFlight.current=false;}
    });
  }
  // The server projection is authoritative, including changes from other tabs.
  const visible=items;
  return (
    <div className="ra-attention-section" aria-busy={pending}>
      {visible.length>0?<ul className="ra-attention-list">
        {visible.map(item=><li key={item.token} className={"ra-tile ra-attention-card "+(item.kind==="commitment"?"ra-attention-commitment":"ra-attention-cadence")}>
          <span className={"ra-activity-icon ra-kind-"+item.kind}><InterfaceIcon name={({"birthday":"cake","cadence":"chat","commitment":"history","role-update":"work","plan-connection":"link"} as const)[item.kind]} className="size-5"/></span>
          <div className="ra-attention-copy">
            {(!item.people || item.people.length < 2) && <Link className="ra-attention-person" href={"/relationships/"+encodeURIComponent(item.personId)}>{item.personLabel}</Link>}
            <h3 className="ra-attention-title">{item.kind === "role-update" ? "You said you’d update " + item.personLabel + " if you accepted a new role." : item.topic}</h3>
            {item.kind === "cadence" && <Link className="ra-inline-link underline" href={"/relationships/"+encodeURIComponent(item.personId)+"?review=cadence#history-heading"}>Adjust contact cadence</Link>}
            {item.kind === "role-update" && <p className="text-sm text-stone-600">You’ve since accepted one.</p>}
            {item.kind === "plan-connection" && <>
              <p className="text-sm">{item.reason}</p>
              <Link className="ra-inline-link underline" href={"/relationships/"+encodeURIComponent(item.personId)+"?prepare=1#preparation"}>Prepare a conversation</Link>
              {item.people && <details><summary>People and private drafts</summary><ConnectionPeople people={item.people}/></details>}
              <details><summary>Review suggestion</summary>
                <form action={respondToPlan.bind(null,item.token)} className="flex flex-wrap gap-3 text-sm">
                  <button name="decision" value="not-relevant">Not relevant</button><button name="decision" value="incorrect">Incorrect</button>
                  <button name="decision" value="later">Later in 3 days</button><button name="decision" value="acted">I acted on this</button>
                </form></details></>}
          </div>
          <div className="ra-attention-tools">
            <Explanation item={item}/>
            {item.kind==="commitment"&&<button type="button" className="ra-attention-done" disabled={pending} onClick={()=>respond(item,"done")}
              aria-label={"Mark commitment for "+item.personLabel+" done"}><span aria-hidden="true">✓</span> Done</button>}
            {item.kind!=="plan-connection" && <button type="button" className="ra-attention-icon" aria-label={"Dismiss suggestion for "+item.personLabel}
              title="Dismiss" disabled={pending} onClick={()=>respond(item,"dismiss")}><span aria-hidden="true">×</span></button>}
          </div>
        </li>)}
      </ul>:showQuiet && <p className="ra-quiet-state">Nothing worth suggesting yet.</p>}
      {receipt&&<div ref={receiptRegion} tabIndex={-1} role="region" aria-label="Dismissal receipt" className="ra-attention-receipt">
        <div className="ra-attention-receipt-row">
          <span role="status">Dismissed · {receipt.personLabel}</span>
          <button type="button" className="ra-attention-receipt-link" disabled={pending} onClick={()=>followup("undo")}>Undo</button>
          <button type="button" className="ra-attention-icon" disabled={pending} aria-label="Close dismissal receipt"
            onClick={()=>{setReceipt(null);setMessage("");}}><span aria-hidden="true">×</span></button>
        </div>
        {receipt.value.kind==="commitment"&&<div className="ra-attention-receipt-row ra-attention-optional">
          <span>Optional feedback:</span>
          <button type="button" className="ra-attention-receipt-link" disabled={pending} onClick={()=>followup("not-important")}
            title="Accurate, but not worth this reminder">Not important</button>
          <button type="button" className="ra-attention-receipt-link" disabled={pending} onClick={()=>followup("incorrect")}
            title="This was not your commitment">Incorrect</button>
        </div>}
      </div>}
      {pending&&<p role="status" className="ra-attention-notice">Saving…</p>}
      {notice&&<p role="status" className="ra-attention-notice">{notice}</p>}
      {message&&<p role="alert" className="ra-attention-notice">{message}</p>}
    </div>
  );
}

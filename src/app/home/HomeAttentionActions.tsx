"use client";

import PersonAvatar from "../PersonAvatar";
import ConnectionPeople, {PrivateDraft} from "../ConnectionPeople";
import type {ConnectionPerson} from "@/lib/connection-group";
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
      {visible.map(item=><article className="ra-opportunity-detail" key={item.token}>
        <header className="ra-detail-heading"><PersonAvatar id={item.personId} name={item.personLabel}/>
          <div><p className="ra-caption">{item.kind==="plan-connection" ? "People for your plan" : item.personLabel}</p>
          <h1>{item.people ? item.people.length+" people came to mind." : item.topic}</h1></div></header>
        <p>{item.reason}</p>
        {item.people && <ConnectionPeople people={item.people} scope={item.token}/>}
        {item.kind!=="plan-connection" && <><Link className="ra-action-link" href={"/relationships/"+encodeURIComponent(item.personId)}>View {item.personLabel}</Link>
          <PrivateDraft draftKey={item.token} label={item.personLabel} initial={item.kind==="birthday" ? "Happy birthday, "+item.personLabel.split(" ")[0]+"!" : item.kind==="cadence" && item.topic.includes("?") ? "Hi "+item.personLabel.split(" ")[0]+", "+item.topic.charAt(0).toLowerCase()+item.topic.slice(1) : "Hi "+item.personLabel.split(" ")[0]+", I was thinking of you. How have you been?"}/></>}
        <Explanation item={item}/>
        <Link className="ra-inline-link" href={"/relationships/"+encodeURIComponent(item.personId)+"?prepare=1#preparation"}>Prepare a conversation</Link>
        {item.kind==="cadence" && <Link className="ra-inline-link" href={"/relationships/"+encodeURIComponent(item.personId)+"?review=cadence#history-heading"}>Adjust contact cadence</Link>}
        {item.kind==="plan-connection" ? <form action={respondToPlan.bind(null,item.token)} className="ra-task-actions">
          <button name="decision" value="later">Later in 3 days</button><details><summary>Review suggestion</summary>
            <button name="decision" value="not-relevant">Not relevant</button> · <button name="decision" value="incorrect">Incorrect</button> · <button name="decision" value="acted">I acted on this</button></details></form> :
          <div className="ra-task-actions">
            {item.kind==="commitment" && <button disabled={pending} onClick={()=>respond(item,"done")}>Mark commitment for {item.personLabel} done</button>}
            <button disabled={pending} onClick={()=>respond(item,"dismiss")} aria-label={"Dismiss suggestion for "+item.personLabel}>Dismiss suggestion</button>
          </div>}
      </article>)}
      {!visible.length && showQuiet && <p>Nothing worth suggesting yet.</p>}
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

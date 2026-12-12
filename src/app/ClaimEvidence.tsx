"use client";

import Link from "next/link";
import {useEffect, useId, useRef, useState} from "react";
import {currentPreparationEvidence} from "./home/preparation-actions";
import {evidenceBasis} from "@/lib/preparation-evidence";
import {homeInteractionDate} from "@/lib/home-date";
import {savedEvidenceHref} from "@/lib/attention-evidence";
import type {AnswerEvidence} from "@/lib/relationship-entry";
import InterfaceIcon from "./InterfaceIcon";

export default function ClaimEvidence({items, label, personId}:{
  items:AnswerEvidence[]; label:string; personId?:string;
}) {
  const id=useId();
  const trigger=useRef<HTMLButtonElement>(null);
  const panel=useRef<HTMLSpanElement>(null);
  const [open,setOpen]=useState(false);
  const [verified,setVerified]=useState<{key:string;available:boolean}|null>(null);
  const person=items[0]?.relationshipId??personId;
  const meeting=items.flatMap(item=>item.sources).find(s=>s.source==="calendar")?.id;
  const basis=evidenceBasis(items);
  const key=JSON.stringify([person,meeting,basis]);
  const current=verified?.key===key ? verified.available : null;
  useEffect(()=>{
    if(!open || !person) return;
    let active=true;
    async function verify(){
      const bytes=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(basis));
      const digest=Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,"0")).join("");
      return currentPreparationEvidence(person!,digest,meeting);
    }
    const finish=(available:boolean)=>{if(active)setVerified({key,available});};
    verify().then(finish,()=>finish(false));
    return ()=>{active=false;};
  },[open,basis,key,person,meeting]);
  useEffect(()=>{
    if(!open) return;
    function position(){
      if(!trigger.current || !panel.current) return;
      const rect=trigger.current.getBoundingClientRect(), box=panel.current;
      const left=Math.max(8,Math.min(rect.left, window.innerWidth-box.offsetWidth-8));
      const below=rect.bottom+4;
      box.style.left=left+"px";
      box.style.top=Math.max(8,Math.min(window.innerHeight-box.offsetHeight-8,
        below+box.offsetHeight<=window.innerHeight ? below : rect.top-box.offsetHeight-4))+"px";
    }
    position();
    window.addEventListener("resize",position);
    window.addEventListener("scroll",position,true);
    return ()=>{window.removeEventListener("resize",position);window.removeEventListener("scroll",position,true);};
  },[open,current]);
  if(!items.some(item=>item.sources.length)) return null;
  return <>{" "}<button type="button" className="ra-claim-trigger" aria-label={"Evidence for "+label} aria-expanded={open}
    ref={trigger} popoverTarget={id}><span aria-hidden="true" className="ra-attention-question">?</span></button>
    <span ref={panel} id={id} popover="auto" role="region" aria-label="Why I know this" className="ra-claim-popover"
      onToggle={event=>{setVerified(null);setOpen(event.newState==="open");}}>
      <span className="ra-evidence-heading">Why I know this
        <button type="button" popoverTarget={id} popoverTargetAction="hide" aria-label="Close evidence"
          onClick={()=>trigger.current?.focus()}><InterfaceIcon name="close"/></button>
      </span>
      {current!==true && <span role="status">{current===false?"This evidence has changed or is unavailable. Reopen preparation for the latest brief.":"Checking saved evidence…"}</span>}
      {current===true && items.flatMap(item=>item.sources.map(source=>{
        const person=item.relationshipId??personId;
        const href=source.href??(person && source.id ? savedEvidenceHref(person,source.id,item.claimId) : undefined);
        const owner=source.href?.startsWith("/moments#moment-") && source.source!=="calendar";
        const derived=source.source==="gmail" || source.source==="transcript" || source.id?.startsWith("pasted:");
        return <span key={item.id+"-"+(source.id??source.href??source.label)} className="ra-evidence-entry">
          <span className="ra-evidence-meta">{source.label} · {homeInteractionDate(source.observedAt)}</span>
          <span><b>{owner?"Your original note":source.source==="calendar"?"Calendar title":item.id==="completed"?"Promise marked fulfilled":derived?"Saved paraphrase":"Saved observation"}</b>{" · "}{item.value}</span>
          {item.status && <span>{item.status}</span>}
          {derived && <span className="ra-evidence-meta">Original wording was not retained with this memory.</span>}
          {href && <Link className="ra-inline-link" href={href}>{source.source==="calendar"?"View calendar entry":owner?"View saved moment":"View saved memory"}</Link>}
        </span>;
      }))}
    </span></>;
}

export function PreparationText({paragraphs,personId}:{paragraphs:{text:string;evidence:AnswerEvidence[]}[];personId?:string}){
  return <div className="ra-prep-text" aria-label="Preparation evidence">{paragraphs.map((part,index)=>{
    const claim=part.evidence[0];
    const heading=!claim ? undefined : claim.id==="last" ? "Last time" :
      claim.id.startsWith("promise:") ? "Promises" : claim.id==="completed" ? "Follow-through" :
      claim.id==="follow-up" ? "Something to ask" : claim.label==="Shared history" ? "How you know each other" :
      claim.sources.some(s=>s.source==="calendar") ? "Upcoming meeting" : claim.label === "Family" || claim.label === "Interests" ? "Life" : "Topics";
    const last=part.text.lastIndexOf(" ")+1;
    return <p key={index}>{heading && <strong className="block mb-1">{heading}</strong>}{part.text.slice(0,last)}<span className="ra-claim-ending">{part.text.slice(last)}
      <ClaimEvidence items={part.evidence} personId={personId} label={part.evidence[0]?.label.toLowerCase()??"this statement"}/></span></p>;
  })}</div>;
}

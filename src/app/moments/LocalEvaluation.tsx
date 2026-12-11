"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import PersonAvatar from "../PersonAvatar";
import { reviewSelectedEvidence, finishSelectedEvaluation } from "./evaluation-actions";
import type { HomeOpportunity } from "@/lib/home-view";

type Offer = NonNullable<Awaited<ReturnType<typeof reviewSelectedEvidence>>>;
type View = {stage:"review"; offer:Offer} | {stage:"result"; item:HomeOpportunity|null; until:number};
const closed = "Review ended. A new comparison needs fresh approval.";
export default function LocalEvaluation({momentId,today}:{momentId:string;today:string}) {
  const [view,setView] = useState<View|null>(null);
  const [notice,setNotice] = useState("");
  const [pending,start] = useTransition();
  const generation = useRef(0);
  const until = view?.stage === "review" ? view.offer.until : view?.until;
  useEffect(() => {
    function end() {
      generation.current++;
      setView(null);
      setNotice(closed);
    }
    const hide = () => { if (document.hidden) end(); };
    const timer = until && setTimeout(end,Math.max(0,until-Date.now()));
    document.addEventListener("visibilitychange",hide);
    window.addEventListener("pagehide",end);
    return () => {
      if (timer) clearTimeout(timer);
      document.removeEventListener("visibilitychange",hide);
      window.removeEventListener("pagehide",end);
    };
  },[until]);
  function review(form:FormData) {
    const attempt = ++generation.current;
    setNotice("");
    start(async () => {
      const offer = await reviewSelectedEvidence(momentId,form).catch(() => null);
      if (generation.current !== attempt) return;
      if (offer && offer.until > Date.now()) setView({stage:"review",offer});
      else setNotice("Review unavailable. Check the code, date and selected observation links.");
    });
  }
  function decide(offer:Offer, approve:boolean) {
    const attempt = ++generation.current;
    start(async () => {
      const result = await finishSelectedEvaluation(offer.handle,approve).catch(() => null);
      if (generation.current !== attempt) return;
      if (approve && result?.ok && offer.until > Date.now()) setView({stage:"result",item:result.item,until:offer.until});
      else {setView(null); setNotice(closed);}
    });
  }
  return <details className="mt-3 text-sm">
    <summary>Evaluate one private connection</summary>
    {!view && <form action={review} className="mt-2 grid gap-2">
      <label>Approval code <input type="password" name="code" autoComplete="off" required maxLength={32}/></label>
      <label>Plan date <input type="date" required name="day" min={today} max={new Date(Date.parse(today)+14*86400000).toISOString().slice(0,10)}/></label>
      <p>In a known person’s Saved evidence, copy the link for one dated observation. Choose up to two to review with this Moment.</p>
      <label>Observation link <input className="border w-full" name="evidence" required maxLength={1800}/></label>
      <label>Second observation link (optional) <input className="border w-full" name="evidence" maxLength={1800}/></label>
      <button className="ra-inline-link" disabled={pending}>Review these sources</button>
    </form>}
    {view?.stage === "review" && <section className="mt-2 grid gap-2">
      <p>Your original note · {view.offer.plan} · planned {view.offer.day}</p>
      {view.offer.observations.map((row,i) => <p key={i}><strong>{row.person}</strong> · {row.source} · {row.day}<br/>Saved paraphrase · {row.value}</p>)}
      <p>Confirm these observations are correctly attributed, still relevant and suitable for this private comparison. The result uses only this selection. The comparison runs on your private server and leaves your relationship records unchanged.</p>
      <button className="ra-small-primary" disabled={pending} onClick={()=>decide(view.offer,true)}>Compare once privately</button>
      <button className="ra-inline-link" disabled={pending} onClick={()=>decide(view.offer,false)}>Withdraw permission</button>
    </section>}
    {view?.stage === "result" && <section className="mt-2" aria-label="Private evaluation result">
      {view.item ? <article className="ra-tile ra-attention-card">
        <PersonAvatar id={view.item.relationshipId} name={view.item.personLabel}/>
        <div className="ra-attention-copy"><strong className="ra-attention-person">{view.item.personLabel}</strong>
          <h3 className="ra-attention-title">{view.item.topic}</h3><p>{view.item.context}</p>
          {view.item.evidence.map((e,i)=><p key={e.id}>{i===0?"Your original note":"Saved paraphrase"} · {e.observedAt} · <Link prefetch={false} className="ra-inline-link underline" href={e.href!}>{e.label}</Link></p>)}
        </div></article> : <p>Nothing worth suggesting from these observations.</p>}
      <button className="ra-inline-link" onClick={()=>{setView(null);setNotice(closed);}}>Dismiss and end evaluation</button>
    </section>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}

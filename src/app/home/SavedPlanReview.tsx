"use client";

import {useState,useTransition} from "react";
import {authorizeSavedPlan,keepSavedPlanPrivate} from "./plan-actions";

export type SavedPlanOffer={handle:string;today:string;lastDay:string;statedDay?:string};

export default function SavedPlanReview({offer}:{offer:SavedPlanOffer}) {
  const [date,setDate]=useState(offer.statedDay??"");
  const [notice,setNotice]=useState("");
  const [pending,start]=useTransition();
  if(notice) return <small role="status" className="ra-moment-notice">{notice}</small>;
  function decide(allow:boolean) {
    start(async()=>{
      try {
        if(allow) await authorizeSavedPlan(offer.handle,date,true);
        else await keepSavedPlanPrivate(offer.handle);
        setNotice(allow?"Home can now consider this plan.":"Kept private.");
      } catch {setNotice("This review has ended. Your moment is still saved.");}
    });
  }
  return <form className="ra-plan-offer" onSubmit={event=>{event.preventDefault();decide(true);}}>
    <label>{offer.statedDay?"Date for Home":"When are you planning to do this?"}
      <input type="date" min={offer.today} max={offer.lastDay} value={date} required onChange={e=>setDate(e.target.value)}/>
    </label>
    <p>If it’s within 14 days, Home can look for someone whose experience could help. This replaces any current Home plan.</p>
    <div><button className="ra-small-primary" disabled={pending || !date}>Allow Home to use this plan</button>
      <button type="button" className="ra-quiet-button" disabled={pending} onClick={()=>decide(false)}>Keep private</button></div>
  </form>;
}

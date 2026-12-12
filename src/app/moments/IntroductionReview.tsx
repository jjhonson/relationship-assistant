"use client";

import {PrivateDraft} from "../ConnectionPeople";
import PersonAvatar from "../PersonAvatar";
import Link from "next/link";
import {useState,useTransition} from "react";
import {reviewIntroduction,dismissIntroduction,closeIntroduction} from "./introduction-actions";

type Option={personId:string;sourceId:string;label:string};
export default function IntroductionReview({options}:{options:Option[]}) {
  const [result,setResult]=useState<Awaited<ReturnType<typeof reviewIntroduction>>>(),[notice,setNotice]=useState(""),[busy,start]=useTransition();
  if(options.length<2) return null;
  function act(fn:()=>Promise<void>){start(async()=>{setNotice("");try{await fn();}catch{setResult(undefined);setNotice("Reopen the two sources to review again.");}});}
  return <section>
    {result ? <div className="space-y-3 mt-3">
      {result.sides.map((side,i)=><div key={side.personId}><div className="ra-detail-heading"><PersonAvatar id={side.personId} name={side.name}/><p><Link className="underline" href={"/relationships/"+side.personId}>{side.name}</Link>{side.need ? " "+side.need.charAt(0).toLowerCase()+side.need.slice(1)+"." : ""}
        {side.need && result.sides[1-i].experience && <> {result.sides[1-i].name} · {result.sides[1-i].experience}.</>}</p></div>
        <Link className="underline text-sm" href={side.href}>{side.sourceLabel} · {side.day} · {side.name}</Link></div>)}
      <p>Decide privately whether to ask each person. Sharing either note requires their permission.</p>
      {result.sides.map(side=><PrivateDraft key={side.personId} label={side.name} initial={"Hi "+side.name.split(" ")[0]+", would you be open to discussing a possible introduction? I can ask the other person first."}/>)}
      <button disabled={busy} className="underline" onClick={()=>act(async()=>{await dismissIntroduction(result.handle);setResult(undefined);setNotice("Dismissed this introduction.");})}>Dismiss this introduction</button>{" · "}
      <button disabled={busy} className="underline" onClick={()=>act(async()=>{await closeIntroduction();setResult(undefined);})}>Done</button>
    </div> : <form className="grid gap-3 mt-3 text-sm" action={form=>act(async()=>{
      const a=options.find(o=>o.sourceId===form.get("a")),b=options.find(o=>o.sourceId===form.get("b"));
      if(!a || !b || a.personId===b.personId){setNotice("Choose two different people.");return;}
      const result=await reviewIntroduction(a,b,form.get("approve")==="yes");setResult(result);
      if(!result)setNotice("No supported introduction between those two sources.");
    })}>
      {["First source","Second source"].map((label,i)=><label key={label}>{label} <select className="block max-w-full" required name={i?"b":"a"} defaultValue=""><option disabled value="">Choose a source</option>
        {options.map(o=><option value={o.sourceId} key={o.personId+o.sourceId}>{o.label}</option>)}</select></label>)}
      <label><input required name="approve" value="yes" type="checkbox"/> Compare only these two notes for my private review.</label>
      <button className="ra-inline-link underline justify-self-start" disabled={busy}>Review possible introduction</button>
    </form>}
    <p role="status">{notice}</p></section>;
}

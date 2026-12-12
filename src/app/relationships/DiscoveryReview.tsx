"use client";

import PersonAvatar from "../PersonAvatar";
import Link from "next/link";
import {useState} from "react";
import type {DiscoveryGoal, discoverySuggestion} from "@/lib/deliberate-discovery";

type Suggestion=NonNullable<ReturnType<typeof discoverySuggestion>>;
export default function DiscoveryReview({suggestions}:{suggestions:Record<DiscoveryGoal,Suggestion|null>}) {
  const [goal,setGoal]=useState<DiscoveryGoal>("extend");
  const [dismissed,setDismissed]=useState<string[]>([]);
  const [later,setLater]=useState<string>();
  const match=suggestions[goal];
  return <section className="ra-discovery">
    {match && !dismissed.includes(match.id) && later!==match.id ? <header className="ra-detail-heading"><PersonAvatar id={match.id} name={match.name} large/>
      <div><h1>{match.name}</h1><p className="ra-caption">Someone you mentioned meeting</p></div></header> : <h1 className="ra-display">Find someone to add</h1>}
    <label className="block my-2">Your goal <select className="rounded border p-2" value={goal} onChange={e=>setGoal(e.target.value as DiscoveryGoal)}>
      <option value="extend">Meet someone new</option><option value="rekindle">Reconnect</option><option value="develop">Develop a shared interest</option>
    </select></label>
    {!match || dismissed.includes(match.id) ? <p>No matching introduction in the notes reviewed.</p> :
      later===match.id ? <button className="ra-action-link" onClick={()=>setLater(undefined)}>Revisit {match.name}</button> :
      <article><h2>Why this person?</h2><blockquote className="ra-quote">{match.wording}</blockquote><p className="ra-caption">Your own note · {match.day.slice(0,10)} · Among the last eight notes reviewed</p>
        <div className="flex flex-wrap items-center gap-4"><Link className="ra-action-link" href={"/captures/"+encodeURIComponent(match.id)}>Get to know {match.name.split(" ")[0]}</Link>
        <button onClick={()=>setLater(match.id)}>Not now</button><button onClick={()=>setDismissed([...dismissed,match.id])}>Not interested this visit</button></div>
      </article>}
  </section>;
}

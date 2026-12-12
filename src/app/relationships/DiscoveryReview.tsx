"use client";

import Link from "next/link";
import {useState} from "react";
import type {DiscoveryGoal, discoverySuggestion} from "@/lib/deliberate-discovery";

type Suggestion=NonNullable<ReturnType<typeof discoverySuggestion>>;
export default function DiscoveryReview({suggestions}:{suggestions:Record<DiscoveryGoal,Suggestion|null>}) {
  const [goal,setGoal]=useState<DiscoveryGoal>("extend");
  const [dismissed,setDismissed]=useState<string[]>([]);
  const [later,setLater]=useState<string>();
  const match=suggestions[goal];
  return <details className="ra-identity"><summary>Find someone to add</summary>
    <p className="mt-3 text-sm">Review one introduction from your recent fictional notes.</p>
    <label className="block my-2">Your goal <select className="rounded border p-2" value={goal} onChange={e=>setGoal(e.target.value as DiscoveryGoal)}>
      <option value="extend">Meet someone new</option><option value="rekindle">Reconnect</option><option value="develop">Develop a shared interest</option>
    </select></label>
    {!match || dismissed.includes(match.id) ? <p>No matching introduction in the notes reviewed.</p> :
      later===match.id ? <button className="ra-action-link" onClick={()=>setLater(undefined)}>Revisit {match.name}</button> :
      <article><h3 className="font-semibold">{match.name}</h3><blockquote className="my-2">{match.wording}</blockquote>
        <div className="flex flex-wrap items-center gap-4"><Link className="ra-action-link" href={"/captures/"+encodeURIComponent(match.id)}>Review note and choose person</Link>
        <button onClick={()=>setLater(match.id)}>Later</button><button onClick={()=>setDismissed([...dismissed,match.id])}>Dismiss for this visit</button></div>
      </article>}
  </details>;
}

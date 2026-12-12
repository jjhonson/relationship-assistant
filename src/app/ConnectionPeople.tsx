"use client";

import PersonAvatar from "./PersonAvatar";
import Link from "next/link";
import {createContext,useContext,useState,type ReactNode} from "react";
import type {ConnectionPerson} from "@/lib/connection-group";

const Drafts=createContext<Map<string,string>|null>(null);
export function DraftProvider({children}:{children:ReactNode}){
  const [cache]=useState(()=>new Map<string,string>());
  return <Drafts.Provider value={cache}>{children}</Drafts.Provider>;
}

export function PrivateDraft({label,initial,draftKey}:{label:string;initial:string;draftKey?:string}) {
  const cache=useContext(Drafts);
  const [draft,setDraft]=useState(()=>draftKey ? cache?.get(draftKey) ?? initial : initial), [status,setStatus]=useState("");
  return <details className="mt-2"><summary>Draft for {label}</summary>
    <label className="block mt-2">Private draft<textarea className="block border rounded w-full p-2" rows={3} value={draft}
      onChange={e=>{setDraft(e.target.value);if(draftKey && cache){if(cache.size>=32 && !cache.has(draftKey))cache.delete(cache.keys().next().value!);cache.set(draftKey,e.target.value);}setStatus("");}}/></label>
    <button className="ra-action-link" type="button" disabled={!draft.trim()} onClick={async()=>{
      try {await navigator.clipboard.writeText(draft);setStatus("Copied to clipboard.");}
      catch {setStatus("Select the draft text to copy it manually.");}
    }}>Copy draft</button><span role="status" className="ml-2 text-sm">{status}</span>
  </details>;
}

export default function ConnectionPeople({people,scope}:{people:ConnectionPerson[];scope?:string}) {
  return <ul className="ra-matches">{people.map(p=><li key={p.href}>
    <PersonAvatar id={p.id} name={p.label}/><Link className="ra-action-link" href={"/relationships/"+encodeURIComponent(p.id)}>{p.label}</Link>
    <p>{p.value}</p><Link className="ra-inline-link underline" href={p.href}>Source · {p.day}</Link>
    <Link className="ra-inline-link ml-3 underline" href={"/relationships/"+encodeURIComponent(p.id)+"?prepare=1#preparation"}>Prepare with {p.label}</Link>
    <PrivateDraft draftKey={scope ? scope+"|"+p.href : undefined} label={p.label} initial={"Hi "+p.label.split(" ")[0]+", could I ask you about your experience with a project I'm planning?"}/>
  </li>)}</ul>;
}

"use client";
import { useEffect,useState,useTransition } from "react";
import { readGranolaPassage } from "./actions";
export default function Passage({personId,sourceId,claim,from,to,label}:{personId:string;sourceId:string;claim:string;from:string;to:string;label:string}) {
  const [result,setResult]=useState<{text:string;message:string}>();
  const [pending,start]=useTransition();
  useEffect(()=>{
    if (!result?.text) return;
    const clear=()=>setResult(undefined);
    const onHide=()=>{if (document.hidden) clear();};
    const timer=setTimeout(clear,60_000);
    window.addEventListener("pagehide",clear);
    document.addEventListener("visibilitychange",onHide);
    return ()=>{clearTimeout(timer);window.removeEventListener("pagehide",clear);document.removeEventListener("visibilitychange",onHide);};
  },[result]);
  return <div className="space-y-1 text-sm"><p>{label} · {from.slice(0,10)} {from.slice(11,19)}–{to.slice(11,19)} UTC</p>
    {result ? <><p role="status">{result.message}</p>{result.text && <blockquote>{result.text}</blockquote>}
      <button className="underline" onClick={()=>setResult(undefined)}>Close passage</button></> :
      <button className="underline" disabled={pending} onClick={()=>start(async()=>{
        try {const passage=await readGranolaPassage(personId,sourceId,claim);if (!document.hidden) setResult(passage);} catch {setResult({text:"",message:"The original passage is unavailable."});}
      })}>{pending?"Checking Granola…":"View supporting passage"}</button>}
  </div>;
}

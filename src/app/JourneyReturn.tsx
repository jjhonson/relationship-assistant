"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";
import {useState,type ReactNode,type MouseEvent} from "react";

export default function JourneyReturn({children}:{children:ReactNode}){
  const path=usePathname();
  const [visit,setVisit]=useState<{from:string;to:string;label:string}|null>(null);
  function track(e:MouseEvent){
    const link=e.target instanceof Element && e.target.closest("a");
    if(!link || e.metaKey || e.ctrlKey || e.shiftKey || link.target==="_blank")return;
    const url=new URL(link.href);
    if(url.origin!==location.origin || url.pathname===path || link.classList.contains("ra-journey-return"))return;
    const label=path.startsWith("/home/opportunity/")?"suggestion":path==="/home/introduction"?"introduction":
      path==="/relationships/discovery"?"discovery":url.pathname==="/settings"?"workspace":undefined;
    if(label)setVisit({from:location.pathname+location.search+location.hash,to:url.pathname,label});
    else setVisit(null);
  }
  return <div className="ra-workspace" onClick={track}>
    {visit?.to===path && <Link className="ra-journey-return" href={visit.from}>‹ Return to {visit.label}</Link>}
    {children}
  </div>;
}

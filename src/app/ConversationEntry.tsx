"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import HomeCapture from "./HomeCapture";
import type { HomePersonChoice } from "@/lib/home-identity";
import { personForPath } from "@/lib/conversation-entry";

export default function ConversationEntry({ people, captureAvailable, questionAvailable, networkQuestionAvailable }: {
  people: HomePersonChoice[]; captureAvailable: boolean; questionAvailable: boolean; networkQuestionAvailable: boolean;
}) {
  const pathname = usePathname();
  const person = personForPath(pathname,people);
  const current = person || pathname === "/" || pathname === "/moments" ? pathname : undefined;
  const [open, setOpen] = useState<string[]>([]);
  const [focused, setFocused] = useState<string>();
  const sessions = [...new Set([...open,...(current ? [current] : [])])];
  const expanded = !!current && focused === current;
  return <div className={expanded ? "ra-dialogue-focused" : ""}>
    {current === "/" && <h1 className="ra-display ra-composer-heading">What would you like to ask or remember?</h1>}
    {sessions.map(path => {
      const origin = personForPath(path,people);
      const visible = current === path;
      if (!origin && path !== "/" && path !== "/moments") return null;
      const label = origin?.label ?? (path === "/" ? "Home" : "Moments");
      return <div key={path}>
        {!visible && <Link className="ra-inline-link block mb-2" href={path}>Resume conversation · {label}</Link>}
        <div hidden={!visible} className="ra-dialogue mb-6">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2 text-xs">
            <span>{origin ? "Ask about "+label : path === "/moments" ? "Your private context" : "Conversation"}</span>
            <button type="button" className="ra-inline-link" aria-expanded={visible && expanded}
              onClick={()=>setFocused(expanded ? undefined : path)}>{expanded ? "Return to "+label : "Expand conversation"}</button>
          </div>
          <HomeCapture people={people} contextRelationshipId={origin?.id} compact={!expanded} moments={path === "/moments"}
            captureAvailable={captureAvailable} questionAvailable={questionAvailable} networkQuestionAvailable={networkQuestionAvailable}
            onDraftChange={active => {if (active) setOpen(paths => paths.includes(path) ? paths : [...paths,path]);}} />
        </div>
      </div>;
    })}
  </div>;
}

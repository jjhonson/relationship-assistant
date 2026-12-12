"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import Link from "next/link";
import InterfaceIcon from "./InterfaceIcon";
import {DraftProvider} from "./ConnectionPeople";
import JourneyReturn from "./JourneyReturn";
import WorkspaceNavigation from "./WorkspaceNavigation";
import HomeCapture, { type ComposerHandle } from "./HomeCapture";
import type { HomePersonChoice } from "@/lib/home-identity";
import { personForPath } from "@/lib/conversation-entry";

import type { StatementDraft } from "@/lib/personal-statement";

const OpenConversation = createContext<(homeCity?: boolean, statement?: StatementDraft) => void>(() => {});
export function AskHere({ children, homeCity, statement }: { children: ReactNode; homeCity?: boolean; statement?: StatementDraft }) {
  const open = useContext(OpenConversation);
  return <button type="button" onClick={() => open(homeCity, statement)} className="ra-ask-here">{children}</button>;
}

type Session = { id: number; path: string; label: string; personId?: string; sourcePath?: string; task?: string };
type Props = {
  greeting: string; personal: boolean; footer: ReactNode; people: HomePersonChoice[]; captureAvailable: boolean; questionAvailable: boolean;
  networkQuestionAvailable: boolean; children: ReactNode;
};

export default function ConversationEntry({ children, people, footer, personal, greeting, ...capabilities }: Props) {
  const path = usePathname();
  const router = useRouter();
  useEffect(()=>{
    const channel=typeof BroadcastChannel==="undefined" ? null : new BroadcastChannel("ra-local-memory-change");
    if (channel) channel.onmessage=e=>{if (e.data==="refresh") window.location.reload();};
    const notifyOtherTabs=()=>channel?.postMessage("refresh");
    window.addEventListener("ra-granola-removed",notifyOtherTabs);
    const restored=(event:PageTransitionEvent)=>{if (event.persisted) window.location.reload();};
    window.addEventListener("pageshow",restored);
    return ()=>{channel?.close();window.removeEventListener("ra-granola-removed",notifyOtherTabs);window.removeEventListener("pageshow",restored);};
  },[]);
  const person = personForPath(path, people);
  const supported = !!person || path === "/" || path === "/moments" || path === "/relationships";
  const label = person?.label ?? (path === "/" ? "Home" : path === "/relationships" ? "People" : "You");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [active, setActive] = useState<Session | null>(null);
  const [nextId, setNextId] = useState(1);
  const composers = useRef(new Map<number, ComposerHandle>());
  const launchButton = useRef<HTMLElement | null>(null);
  const returningTo = useRef<string | null>(null);
  const focused = !!active && active.path === path;
  const fresh: Session = { id: nextId, path, label, personId:person?.id };
  const visibleId = focused ? active.id : supported ? fresh.id : null;
  const mounted = supported && !focused ? [...sessions, fresh] : sessions;

  const close = useCallback((session: Session, sourcePath?: string) => {
    const task = composers.current.get(session.id)?.task;
    const keep = !!sourcePath || composers.current.get(session.id)?.unfinished();
    setSessions(all => keep
      ? all.map(s => s.id === session.id ? { ...s, sourcePath, task } : s)
      : all.filter(s => s.id !== session.id));
    setActive(null);
  }, []);

  // Navigation can also come from browser Back or the global destination links.
  useLayoutEffect(() => {
    if (returningTo.current === path) returningTo.current = null;
    if (active && active.path !== path && returningTo.current !== active.path) close(active);
  }, [active, path, close]);

  function engage(session: Session) {
    if (active?.id === session.id) return;
    launchButton.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (session.id === nextId) {
      const inspected = sessions.filter(s => s.sourcePath && s.path === path && !composers.current.get(s.id)?.unfinished());
      setSessions(all => [...all.filter(s => !inspected.includes(s)), session]);
      setNextId(id => id + 1);
    }
    setActive(session);
    if (session.path !== path || (session.sourcePath && (window.location.search || window.location.hash))) {
      returningTo.current = session.path;
      router.push(session.path);
    }
  }

  function finish() {
    if (!active) return;
    close(active);
    requestAnimationFrame(() => {
      const target = launchButton.current;
      if (target?.isConnected && target.getClientRects().length) target.focus();
      else if (target?.id && document.getElementById(target.id)) document.getElementById(target.id)?.focus();
      else (document.querySelector<HTMLElement>(".ra-ask-here, #workspace-title") ?? document.getElementById("main-content"))?.focus();
    });
  }

  return <DraftProvider><div className="ra-shell">
    <WorkspaceNavigation onDestination={() => { if (active) close(active); }}/>
    <JourneyReturn>
      <header className="ra-topbar"><Link className="ra-top-name" href="/"><InterfaceIcon name="layers"/>Relationship Agent</Link>
        <small className="ra-mode">{personal ? "Personal alpha" : "Fictional development"}</small>
        <div>{supported && !focused && <button onClick={() => {composers.current.get(fresh.id)?.rememberNote(); engage({...fresh, task:"Remember"});}}>＋ Remember</button>}
        <Link href="/settings" aria-label="Settings" className="ra-settings-link"><InterfaceIcon name="settings"/></Link></div>
      </header>
      <main id="main-content" tabIndex={-1} className={"ra-content" + (focused ? " ra-docked" : path === "/" ? " ra-home-workspace" : "")}>
        {!focused && path === "/" && <h1 id="workspace-title" tabIndex={-1} className="ra-display">{greeting}</h1>}
        {mounted.map(session => {
          const visible = session.id === visibleId;
          return <div className={focused ? "ra-dialogue-focused" : "ra-entry-dock"} key={session.id} hidden={!visible || (!focused && path !== "/")}>
            <HomeCapture {...capabilities} people={people} contextRelationshipId={session.personId}
              moments={session.path === "/moments" && session.task !== "Remember"} compact={!focused || !visible} focused={focused && visible}
              onRemembered={()=>{setSessions(all=>all.filter(s=>s.id!==session.id));setActive(null);}}
              originLabel={session.label} onEngage={() => engage(session)} onFinish={finish}
              onInspect={href => close(session, new URL(href, window.location.href).pathname)}
              ref={handle => { if (handle) composers.current.set(session.id, handle); else composers.current.delete(session.id); }} />
          </div>;
        })}
        <div hidden={focused} className="ra-route-pane">
          {!focused && sessions.filter(s => s.path === path || s.sourcePath === path).map(s =>
            <button key={s.id} type="button" className="ra-resume" onClick={() => engage(s)}>
              Resume {s.label} conversation{s.task && s.task !== s.label ? " · " + s.task : ""}
            </button>)}
          <OpenConversation.Provider value={(homeCity, statement) => {
            if (statement && path === "/moments") composers.current.get(fresh.id)?.draftStatement(statement);
            if (homeCity && person) composers.current.get(fresh.id)?.draftHomeCity();
            engage(fresh);
          }}>
            <div className="ra-route-content">{children}</div>
          </OpenConversation.Provider>
        </div>
      </main>
      {!focused && footer}
    </JourneyReturn>
  </div></DraftProvider>;
}

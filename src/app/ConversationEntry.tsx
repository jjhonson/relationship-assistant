"use client";

import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import InterfaceIcon from "./InterfaceIcon";
import ActivityArt from "./ActivityArt";
import WorkspaceNavigation from "./WorkspaceNavigation";
import HomeCapture, { type ComposerHandle } from "./HomeCapture";
import { starters } from "@/lib/dialogue-intents";
import type { HomePersonChoice } from "@/lib/home-identity";
import { personForPath } from "@/lib/conversation-entry";

const OpenConversation = createContext<(homeCity?: boolean) => void>(() => {});
export function AskHere({ children, homeCity }: { children: ReactNode; homeCity?: boolean }) {
  const open = useContext(OpenConversation);
  return <button type="button" onClick={() => open(homeCity)} className="ra-ask-here">{children}</button>;
}

type Session = { id: number; path: string; label: string; personId?: string; sourcePath?: string; task?: string };
type Props = {
  personal: boolean; footer: ReactNode; people: HomePersonChoice[]; captureAvailable: boolean; questionAvailable: boolean;
  networkQuestionAvailable: boolean; children: ReactNode;
};

export default function ConversationEntry({ children, people, footer, personal, ...capabilities }: Props) {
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
  const supported = !!person || path === "/" || path === "/moments";
  const label = person?.label ?? (path === "/" ? "Home" : "Moments");
  const [sessions, setSessions] = useState<Session[]>([]);
  const [active, setActive] = useState<Session | null>(null);
  const [nextId, setNextId] = useState(1);
  const composers = useRef(new Map<number, ComposerHandle>());
  const launchButton = useRef<HTMLElement | null>(null);
  const returningTo = useRef<string | null>(null);
  const focused = !!active && active.path === path;
  const fresh = { id: nextId, path, label, personId:person?.id };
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

  return <div className="ra-shell">
    <WorkspaceNavigation personal={personal} onDestination={() => { if (active) close(active); }}/>
    <div className="ra-workspace">
      <main id="main-content" tabIndex={-1} className={"ra-content" + (focused || path === "/" ? " ra-docked" : "")}>
        <div hidden={focused} className="ra-route-pane">
          {!focused && path === "/" && <>
            <h1 id="workspace-title" tabIndex={-1} className="ra-display mb-5">Home</h1>
            {capabilities.networkQuestionAvailable && <div className="ra-starters" aria-label="Activities">
              {starters.map((starter, index) => <button type="button" id={"activity-"+index} key={starter} onClick={() => {
                composers.current.get(fresh.id)?.start(starter);
              }}>
                <ActivityArt activity={starter} />
                <span className="ra-activity-label">{starter}<InterfaceIcon name="arrow" /></span>
              </button>)}
            </div>}
          </>}
          {!focused && sessions.filter(s => s.path === path || s.sourcePath === path).map(s =>
            <button key={s.id} type="button" className="ra-resume" onClick={() => engage(s)}>
              Resume {s.label} conversation{s.task && s.task !== s.label ? " · " + s.task : ""}
            </button>)}
          <OpenConversation.Provider value={homeCity => {
            if (homeCity && person) composers.current.get(fresh.id)?.draftHomeCity();
            engage(fresh);
          }}>
            <div className="ra-route-content">{children}</div>
          </OpenConversation.Provider>
        </div>
        {mounted.map(session => {
          const visible = session.id === visibleId;
          return <div className={focused ? "ra-dialogue-focused" : "ra-entry-dock"} key={session.id} hidden={!visible || (!focused && path !== "/")}>
            <HomeCapture {...capabilities} people={people} contextRelationshipId={session.personId}
              moments={session.path === "/moments"} compact={!focused || !visible} focused={focused && visible}
              originLabel={session.label} onEngage={() => engage(session)} onFinish={finish}
              onInspect={href => close(session, new URL(href, window.location.href).pathname)}
              ref={handle => { if (handle) composers.current.set(session.id, handle); else composers.current.delete(session.id); }} />
          </div>;
        })}
      </main>
      {footer}
    </div>
  </div>;
}

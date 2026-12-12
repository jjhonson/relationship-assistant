"use client";

import {createContext, useContext, useState, type ReactNode} from "react";
import type {DirectoryCriterion, DirectoryFilters} from "@/lib/network-directory";
import type {MapViewport} from "@/lib/network-map";

type DirectoryState = {
  revision: string;
  filters: DirectoryFilters;
  criteria: DirectoryCriterion[];
  expanded: boolean;
  view: "list" | "map";
};
type MapState = {filterKey:string; manual:{filterKey:string;view:MapViewport}|null;selected:number[]};
type Session = {directory?: DirectoryState; map?: MapState};
function createSession() {
  const snapshot: Session = {};
  return {
    read: () => snapshot as Readonly<Session>,
    remember: (update: Partial<Session>) => Object.assign(snapshot, update),
  };
}
const DirectoryContext = createContext<ReturnType<typeof createSession> | null>(null);

export default function DirectorySession({children}:{children:ReactNode}) {
  const [session] = useState(createSession);
  return <DirectoryContext.Provider value={session}>{children}</DirectoryContext.Provider>;
}

export function useDirectorySession() {
  return useContext(DirectoryContext);
}

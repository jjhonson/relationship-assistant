/** Presentation only. Do not treat a route or a visual tile as new evidence. */
export function workspaceSection(pathname: string): "/" | "/relationships" | "/moments" | null {
  if (pathname === "/") return "/";
  if (pathname === "/relationships" || pathname.startsWith("/relationships/")) return "/relationships";
  if (pathname === "/moments" || pathname.startsWith("/moments/")) return "/moments";
  return null;
}

export function personInitials(label: string): string {
  const words = label.trim().replace(/\s*\(fictional\)$/i, "").trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map(word => Array.from(word)[0].toLocaleUpperCase()).join("") || "?";
}

/** The first already-ranked opportunity may be featured. No extra ranking or filler. */
export function splitHomeOpportunities<T>(ordered: readonly T[]): { featured: T | undefined; remaining: T[] } {
  const [featured, ...remaining] = ordered;
  return { featured, remaining };
}

"use client";

export default function RelationshipLoadError({reset}:{reset:()=>void}) {
  return <section role="alert" className="space-y-3">
    <h2>Relationship records couldn’t be loaded</h2>
    <button type="button" className="underline" onClick={reset}>Try again</button>
  </section>;
}

import type { Starter } from "@/lib/dialogue-intents";

const illustrations = {
  "Add someone": <>
    <g transform="rotate(-15 80 64)">
      <rect x="23" y="24" width="109" height="70" rx="8" fill="currentColor" opacity=".43" />
      <circle cx="44" cy="45" r="8" fill="var(--ra-neutral-tile)" />
    </g>
    <g transform="rotate(8 113 70)">
      <rect x="52" y="37" width="119" height="75" rx="9" fill="var(--ra-canvas)" />
      <rect x="63" y="49" width="32" height="43" rx="15" fill="var(--ra-clay-tile)" />
      <circle cx="79" cy="64" r="6" fill="var(--ra-clay-ink)" />
      <path d="M68 83q1-18 11-12 10-6 11 12" fill="var(--ra-clay-ink)" />
      <path d="M106 59h46m-46 12h31" stroke="var(--ra-neutral-ink)" strokeWidth="4" strokeLinecap="round" />
      <path d="M64 102h59" stroke="var(--ra-divider)" strokeWidth="3" />
    </g>
  </>,
  "Prepare for a conversation": <>
    <g transform="rotate(-10 75 47)">
      <path d="M31 18h76q10 0 10 10v36q0 10-10 10H59L40 87V74h-9q-9 0-9-10V28q0-10 9-10Z" fill="currentColor" opacity=".6" />
      <path d="M38 37h56m-56 12h35" stroke="var(--ra-sage-ink)" strokeWidth="4" strokeLinecap="round" />
    </g>
    <g transform="rotate(7 122 81)">
      <path d="M83 48h78q10 0 10 10v36q0 10-10 10h-2v14l-21-14H83q-10 0-10-10V58q0-10 10-10Z" fill="var(--ra-sage-tile)" />
      <g fill="var(--ra-sage-ink)"><circle cx="98" cy="76" r="4" /><circle cx="122" cy="76" r="4" /><circle cx="146" cy="76" r="4" /></g>
    </g>
  </>,
  "Find someone in my network": <>
    <path d="m35 43 58 12 44-32m-44 32 64 29m-64-29-42 46m-16-58 16 58" stroke="currentColor" fill="none" opacity=".65" strokeWidth="2" />
    <g fill="var(--ra-clay-tile)"><circle cx="35" cy="43" r="10" /><circle cx="137" cy="23" r="7" /><circle cx="157" cy="84" r="12" /><circle cx="51" cy="101" r="7" /></g>
    <path d="m110 78 22 25" stroke="var(--ra-ochre-tile)" strokeWidth="11" strokeLinecap="round" />
    <circle cx="92" cy="58" r="27" fill="var(--ra-clay-tile)" stroke="var(--ra-canvas)" strokeWidth="5" />
    <g fill="var(--ra-clay-ink)"><circle cx="92" cy="52" r="6" /><path d="M80 69q1-10 12-10t12 10Z" /></g>
  </>,
  "Remember something": <>
    <rect x="48" y="18" width="83" height="95" rx="5" transform="rotate(-13 90 65)" fill="currentColor" opacity=".52" />
    <g transform="rotate(8 103 65)">
      <path d="M65 13h58l23 23v70q0 7-7 7H65q-6 0-6-7V20q0-7 6-7Z" fill="var(--ra-ochre-tile)" />
      <path d="M123 13v18q0 5 5 5h18" fill="var(--ra-canvas)" />
      <path d="M73 13h16v29l-8-5-8 5Z" fill="var(--ra-clay-ink)" />
      <path d="M75 55h54m-54 13h44m-44 13h51m-51 13h28" fill="none" stroke="var(--ra-ochre-ink)" opacity=".7" strokeWidth="3" strokeLinecap="round" />
    </g>
  </>,
} satisfies Record<Starter, React.ReactNode>;

export default function ActivityArt({ activity }: { activity: Starter }) {
  return <svg viewBox="0 0 192 132" aria-hidden="true" className="ra-activity-art">{illustrations[activity]}</svg>;
}

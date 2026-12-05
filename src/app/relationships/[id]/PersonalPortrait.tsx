import Link from "next/link";
import { savedEvidenceHref } from "@/lib/attention-evidence";
import type { PortraitGroup } from "@/lib/relationship-overview";
import { homeInteractionDate } from "@/lib/home-view";

type Item = PortraitGroup["items"][number];

function portraitWording(item: Item, today: string) {
  if (Date.parse(today) - Date.parse(item.date) > 365 * 86400000) return homeInteractionDate(item.date) + " · " + item.label + ": " + item.value;
  if (/^(spouse|child|work location|profile location|location \(meaning unclear\))$/i.test(item.label))
    return item.label + ": " + item.value;
  if (item.label === "Interest" && /^[a-z]+ing [\p{L} -]+$/u.test(item.value))
    return "Enjoys " + item.value;
  return item.value;
}

function Detail({item, personId, today}: {item:Item; personId:string; today:string}) {
  return <li>
    <details>
      <summary className="cursor-pointer">{portraitWording(item, today)}</summary>
      <p className="mt-1 text-xs">{item.label} · {homeInteractionDate(item.date)} {item.sourceId &&
        <Link className="underline" href={savedEvidenceHref(personId,item.sourceId)}>View source</Link>}</p>
    </details>
  </li>;
}

export default function PersonalPortrait({groups, personId, today}: {groups:PortraitGroup[]; personId:string; today:string}) {
  if (!groups.length) return <p className="text-sm text-stone-600">No shared memories here yet.</p>;
  return <div className="ra-portrait">{groups.map(group =>
    <section key={group.label} className="ra-tile" id={group.label === "Work & projects" ? "professional-experience" : undefined}>
      <h3>{group.label}</h3>
      <ul>{group.items.slice(0,3).map(item => <Detail key={item.id} item={item} personId={personId} today={today}/>)}</ul>
      {group.items.length > 3 && <details className="mt-2 text-sm"><summary>More ({group.items.length-3})</summary>
        <ul>{group.items.slice(3).map(item => <Detail key={item.id} item={item} personId={personId} today={today}/>)}</ul>
      </details>}
    </section>)}</div>;
}

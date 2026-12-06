import { relationshipVoice } from "@/lib/relationship-wording";
import Link from "next/link";
import { inspectSavedEvidence, savedEvidenceHref } from "@/lib/attention-evidence";
import type { PortraitGroup } from "@/lib/relationship-overview";
import type { RelationshipRecord } from "@/lib/relationship-record";
import { homeInteractionDate } from "@/lib/home-view";

export default function PersonalPortrait({groups, record, today, captureIds}: {groups:PortraitGroup[]; record:RelationshipRecord; today:string; captureIds:ReadonlySet<string>}) {
  const wording = relationshipVoice(record);
  if (!groups.length) return <p className="text-sm text-stone-600">No shared memories here yet.</p>;
  return <div className="ra-portrait">{groups.map(group =>
    <section key={group.label} className="ra-tile" id={group.label === "Work & projects" ? "professional-experience" : undefined}>
      <h3>{group.label}</h3>
      <ul>{group.items.map(item => {
        const evidence = item.sourceId ? inspectSavedEvidence(record,item.sourceId,item.id) : null;
        const discreet = /\b(?:health|caregiving|family care|diagnosis|treatment|recovery)\b/i.test(item.label);
        const other = evidence?.details.filter(row => row.claimId !== item.id);
        const dated = Date.parse(today) - Date.parse(item.date) > 365 * 86400000 || /\b(?:present|next|last|this year|today|tomorrow)\b/i.test(item.value);
        return <li key={item.id}><details>
          <summary className="cursor-pointer"><strong>{wording(item.label)}</strong>{discreet ? " · Details" : " · "+wording(item.value)}
            {dated && <small> · As of {homeInteractionDate(item.date)}</small>}
          </summary>
          {discreet && <p className="mt-1 text-sm">{wording(item.value)}</p>}
          {evidence && <div className="mt-2 space-y-1 text-xs text-stone-600">
            <p>Saved interpretation · {evidence.label} · {homeInteractionDate(evidence.day)}{evidence.assumedYear && " (year inferred)"}</p>
            {evidence.captureId && captureIds.has(evidence.captureId) ? <Link href={"/captures/"+encodeURIComponent(evidence.captureId)} className="underline">View saved memory</Link> :
              <p>The original passage is not stored here.</p>}
            {evidence.canLink && <Link className="underline" href={savedEvidenceHref(record.id,evidence.id,item.id)}>Source details and reference</Link>}
            {!!other?.length && <details><summary>Other context from this source</summary>
              <ul>{other.map(row => <li key={row.label+"\n"+row.value}>{row.label} · {row.value}</li>)}</ul>
            </details>}
          </div>}
        </details></li>;
      })}</ul>
    </section>)}</div>;
}

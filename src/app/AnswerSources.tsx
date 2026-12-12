import ConnectionPeople from "./ConnectionPeople";
import {PreparationText} from "./ClaimEvidence";
import Link from "next/link";
import type { AnswerEvidence, PersonEntryAnswer } from "@/lib/relationship-entry";
import { homeInteractionDate } from "@/lib/home-date";
import { savedEvidenceHref } from "@/lib/attention-evidence";

function Sources({ items, personId }: { items: AnswerEvidence[]; personId?: string }) {
  return <details className="ra-answer-sources">
    <summary>{items.length === 1 && items[0].sources.length === 1 ? "Source" : "Sources"}</summary>
    <ul>{items.map(item => <li key={item.id}>
      <p>{item.label} · {item.value}</p>
      {item.status && <p>{item.status}</p>}
      {item.sources.map(source => {
        const person = item.relationshipId ?? personId;
        const type = {calendar:"Reviewed calendar",gmail:"Email",transcript:"Transcript",manual:"Manual entry",capture:"Saved memory"}[source.source];
        const label = type + " · " + source.label + " · " + homeInteractionDate(source.observedAt);
        const href = source.href ?? (person && source.id && savedEvidenceHref(person, source.id, item.claimId));
        return <p key={source.id ?? label}>{href ? <Link className="underline" href={href}>{label}</Link> : label}</p>;
      })}
    </li>)}</ul>
    {items.some(item => item.sources.some(s => s.id?.startsWith("pasted:") || s.source === "transcript")) &&
      <p>This memory was extracted from the conversation. The original transcript was not retained.</p>}
  </details>;
}

export default function AnswerSources({ answer, personId, scope }: { scope?:string; answer: PersonEntryAnswer; personId?: string }) {
  if(answer.connections) return <ConnectionPeople people={answer.connections} scope={scope}/>;
  if(answer.paragraphs) return <PreparationText paragraphs={answer.paragraphs} personId={personId}/>;
  return <>
    {answer.note && <p className="mt-1 text-sm text-stone-600">{answer.note}</p>}
    {answer.peopleResult ? <ul className="ra-matches">{answer.evidence.map(item =>
      <li key={item.id}>
        <Link className="ra-inline-link underline" href={"/relationships/" + encodeURIComponent(item.relationshipId!)}>{item.label}</Link>
        <p>{item.value}</p>
        <p className="text-sm text-stone-600">{item.status} · {homeInteractionDate(item.observedAt)}</p>
        {item.sources.length > 0 && <Sources items={[item]} />}
      </li>)}</ul> : answer.evidence.length > 0 && <Sources items={answer.evidence} personId={personId} />}
  </>;
}

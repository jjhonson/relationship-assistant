import { granolaConnection } from "@/lib/granola/connection";
import { factKey } from "@/lib/granola/meeting";
import type { RelationshipRecord,RelationshipSource } from "@/lib/relationship-record";
import {pilotRequested} from "@/lib/granola/mode";
import RemoveMeeting from "./RemoveMeeting";
import Passage from "./Passage";

export default function GranolaEvidence({person,source,claim}:{person:RelationshipRecord;source:RelationshipSource;claim?:string}) {
  const receipt=source.granola!;
  let connected=false,canOpen=false;
  try {const config=granolaConnection();connected=config.fictional && config.scope===receipt.scope;canOpen=connected || (!!config.model && config.scope===receipt.scope);} catch { /* The retained interpretation is still readable. */ }
  const spans=!receipt.observations ? [] : person.durableFacts.flatMap(f=>{
    if ((claim && claim!=="fact:"+f.id) || !f.sourceIds.includes(source.id) || f.lastObservedAt!==source.observedAt) return [];
    const span=receipt.spans.find(s=>s.claim===factKey(f));
    return span ? [{...span,label:f.label+" · "+f.value}] : [];
  });
  return <div className="space-y-2"><p>{receipt.range?"Partial meeting":"Complete meeting"} · imported {receipt.importedAt.slice(0,10)}</p>
    {receipt.encounterDateReview && <p>You confirmed the encounter date.</p>}
    {receipt.correspondentReview==="owner-confirmed" && <p>You confirmed the correspondent and speaker roles for this meeting.</p>}
    {canOpen && receipt.url && <a href={receipt.url} target="_blank" rel="noreferrer noopener" className="underline">Open original Granola meeting</a>}
    {!connected ? <p>Original passage unavailable for this connection.</p> : spans.length ? <>
      <p>Passages are checked against Granola when opened.</p>{spans.map(s=><Passage key={source.id+s.claim} personId={person.id} sourceId={source.id} claim={s.claim} from={s.from} to={s.to} label={s.label}/>)}</> :
      <p>An exact supporting passage is unavailable for this memory.</p>}
    {!pilotRequested() && <RemoveMeeting personId={person.id} sourceId={source.id}/>}
  </div>;
}

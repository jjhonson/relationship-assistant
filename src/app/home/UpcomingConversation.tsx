import Link from "next/link";
import type {SelectedEvent} from "@/lib/selected-calendar";
import type {PreparationParagraph} from "@/lib/dialogue-recall";
import ClaimEvidence from "../ClaimEvidence";
import InterfaceIcon from "../InterfaceIcon";

export function meetingDateParts(start:string,zone:string) {
  const parts=new Intl.DateTimeFormat("en-US",{timeZone:zone,month:"short",day:"numeric",weekday:"short"}).formatToParts(new Date(start));
  const part=(type:Intl.DateTimeFormatPartTypes)=>parts.find(p=>p.type===type)?.value;
  const time=new Intl.DateTimeFormat("en-US",{timeZone:zone,hour:"numeric",minute:"2-digit",timeZoneName:"short"}).format(new Date(start));
  return {month:part("month"),day:part("day"),weekday:part("weekday"),time};
}

export default function UpcomingConversation({id,event,personLabel,cue}:{id:string;event:SelectedEvent;personLabel:string;cue?:PreparationParagraph}) {
  const parts=meetingDateParts(event.start,event.zone);
  const person="/relationships/"+encodeURIComponent(event.personId);
  return <article className="ra-meeting-card">
    <time className="ra-meeting-date" dateTime={event.start} aria-label={new Intl.DateTimeFormat("en-US",{timeZone:event.zone,dateStyle:"full"}).format(new Date(event.start))}>
      <span>{parts.month}</span><b>{parts.day}</b><span>{parts.weekday}</span>
    </time>
    <div className="ra-meeting-main">
      <h3><Link className="ra-meeting-person" href={person}>{personLabel}</Link></h3>
      <div className="ra-meeting-title">{event.title}</div>
      <div className="ra-meeting-time"><time dateTime={event.start}>{parts.time}</time>
        <ClaimEvidence label="this calendar entry" items={[{id,label:"Calendar title",value:event.title,observedAt:event.start.slice(0,10),
          sources:[{id,source:"calendar",label:"Scheduled meeting",observedAt:new Intl.DateTimeFormat("sv-SE",{timeZone:event.zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(event.start)),href:"/moments#moment-"+id}]}]}/></div>
      {cue && <p className="ra-meeting-cue">{cue.text}<ClaimEvidence label={cue.evidence[0].label.toLowerCase()} items={cue.evidence}/></p>}
      <Link className="ra-small-primary ra-prepare-link" href={person+"?prepare=1&meeting="+encodeURIComponent(id)+"#preparation"}>
        Prepare for conversation<InterfaceIcon name="arrow"/></Link>
    </div>
  </article>;
}

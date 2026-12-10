import {pilotRequested} from "@/lib/granola/mode";
import Link from "next/link";
import HomeAttentionSection from "./home/HomeAttentionActions";
import { homeOpportunityToken } from "@/lib/home-opportunity-feedback";
import { homeAttentionReason, homeAttentionSources } from "@/lib/attention-evidence";
import { homeAttention, calendarHomeView } from "@/lib/relationship-store";
import { connectedPreview } from "@/lib/connected-plan";
import { calendarWhen } from "@/lib/selected-calendar";
import CalendarPanel from "./home/CalendarPanel";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const {people,opportunities} = await homeAttention(process.env.RELATIONSHIP_USER_LABEL ?? "Jason", true);
  const byId = new Map(people.map(person => [person.id, person]));
  const {grant,meetings}=await calendarHomeView();
  const expired=!!grant?.refreshedAt && Date.now()-Date.parse(grant.refreshedAt)>=86400000;

  return (
    <div className="ra-home">
      <section aria-labelledby="opportunities-heading" className="ra-home-section">
        <h2 id="opportunities-heading" className="ra-section-title">Worth your attention</h2>
        <HomeAttentionSection items={opportunities.flatMap(item => {
          const person = byId.get(item.relationshipId);
          if (!person) return [];
          return [{personId:item.relationshipId,personLabel:item.personLabel,token:homeOpportunityToken(person,item),
            kind:item.kind,topic:item.topic,reason:homeAttentionReason(item),
            sources:homeAttentionSources(item)}];
        })} />
      </section>
      {meetings.length>0 && <section aria-label="Upcoming conversations" className="ra-home-section">
        <h2 className="ra-section-title">Upcoming conversations</h2>
        {meetings.map(({event,id,personLabel})=><div key={id} className="ra-tile p-4">
          <h3><Link className="underline" href={"/relationships/"+event.personId}>{personLabel}</Link></h3>
          <p>{event.title} · {calendarWhen(event)}</p>
          <Link className="ra-inline-link underline" href={"/relationships/"+event.personId+"?prepare=1#preparation"}>Prepare for this meeting</Link>
          {" · "}<Link className="underline" href={"/moments#moment-"+id}>Calendar entry</Link>
        </div>)}</section>}
      {grant && (expired || grant.coverage && grant.coverage!=="complete") && <p role="status">Upcoming conversations need a calendar refresh.</p>}
      {connectedPreview() && <CalendarPanel grant={grant && {id:grant.id,revision:grant.revision,account:grant.account,
        refreshedAt:grant.refreshedAt,coverage:grant.coverage}} expired={expired}/>}
      <Link href="/home/granola" prefetch={false} className="ra-inline-link underline">{pilotRequested() ? "Preview a Granola conversation" : "Import a Granola conversation"}</Link>


    </div>
  );
}

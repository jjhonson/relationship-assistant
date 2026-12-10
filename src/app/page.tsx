import {pilotRequested} from "@/lib/granola/mode";
import Link from "next/link";
import HomeAttentionSection from "./home/HomeAttentionActions";
import { homeOpportunityToken } from "@/lib/home-opportunity-feedback";
import { homeAttentionReason, homeAttentionSources } from "@/lib/attention-evidence";
import { homeAttention, calendarHomeView } from "@/lib/relationship-store";
import { connectedPreview } from "@/lib/connected-plan";
import UpcomingConversation from "./home/UpcomingConversation";
import CalendarPanel from "./home/CalendarPanel";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const {people,opportunities} = await homeAttention(process.env.RELATIONSHIP_USER_LABEL ?? "Jason", true);
  const byId = new Map(people.map(person => [person.id, person]));
  const {grant,meetings,expired}=await calendarHomeView();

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
      {connectedPreview() && <section aria-label="Upcoming conversations" className="ra-home-section ra-upcoming">
        <div className="ra-section-heading"><h2 className="ra-section-title">Upcoming conversations</h2>
          <CalendarPanel grant={grant && {id:grant.id,revision:grant.revision,account:grant.account,refreshedAt:grant.refreshedAt,coverage:grant.coverage}} expired={expired}/>
        </div>
        {meetings.map(meeting=><UpcomingConversation key={meeting.id} {...meeting}/>)}
        {grant && !meetings.length && grant.coverage==="complete" && !expired && <p className="ra-quiet-state">No upcoming conversations on this calendar.</p>}
      </section>}
      <Link href="/home/granola" prefetch={false} className="ra-inline-link underline">{pilotRequested() ? "Preview a Granola conversation" : "Import a Granola conversation"}</Link>


    </div>
  );
}

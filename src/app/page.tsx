import HomeAttentionSection from "./home/HomeAttentionActions";
import { homeOpportunityToken } from "@/lib/home-opportunity-feedback";
import { homeAttentionReason, homeAttentionSources } from "@/lib/attention-evidence";
import { homeAttention, calendarHomeView } from "@/lib/relationship-store";
import { connectedPreview } from "@/lib/connected-plan";
import UpcomingConversation from "./home/UpcomingConversation";


export const dynamic = "force-dynamic";

export default async function HomePage() {
  const {people,opportunities} = await homeAttention(process.env.RELATIONSHIP_USER_LABEL ?? "Jason", true);
  const byId = new Map(people.map(person => [person.id, person]));
  const {meetings}=await calendarHomeView();

  return (
    <div className="ra-home">
      <section aria-labelledby="opportunities-heading" className="ra-home-section">
        <h2 id="opportunities-heading" className="ra-section-title">Worth your attention</h2>
        {connectedPreview() && meetings.length > 0 && <div role="region" aria-label="Upcoming conversations" className="ra-home-meetings">
          {meetings.map(meeting=><UpcomingConversation key={meeting.id} {...meeting}/>)}
        </div>}
        <HomeAttentionSection showQuiet={!connectedPreview() || meetings.length === 0} items={opportunities.flatMap(item => {
          const person = byId.get(item.relationshipId);
          if (!person) return [];
          return [{personId:item.relationshipId,personLabel:item.personLabel,token:homeOpportunityToken(person,item),
            people:item.people,kind:item.kind,topic:item.topic,reason:homeAttentionReason(item),
            sources:homeAttentionSources(item)}];
        })} />
      </section>
    </div>
  );
}

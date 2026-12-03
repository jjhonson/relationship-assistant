import Link from "next/link";
import HomeAttentionSection from "./home/HomeAttentionActions";
import { homeOpportunityToken } from "@/lib/home-opportunity-feedback";
import { homeAttentionReason, savedEvidenceHref } from "@/lib/attention-evidence";
import {
  homeInteractionDate, selectHomeOpportunities,
} from "@/lib/home-view";
import { listRelationships } from "@/lib/relationship-store";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const people = await listRelationships();
  const opportunities = selectHomeOpportunities(people, process.env.RELATIONSHIP_USER_LABEL ?? "Jason");
  const byId = new Map(people.map(person => [person.id, person]));

  return (
    <div className="ra-home">
      <section aria-labelledby="opportunities-heading" className="ra-home-section">
        <h2 id="opportunities-heading" className="ra-section-title">Worth your attention</h2>
        <HomeAttentionSection items={opportunities.flatMap(item => {
          const person = byId.get(item.relationshipId);
          if (!person) return [];
          return [{personId:item.relationshipId,personLabel:item.personLabel,token:homeOpportunityToken(person,item),
            kind:item.kind,topic:item.topic,reason:homeAttentionReason(item),
            sources:item.evidence.map(source=>({id:source.id,label:source.label+" · "+homeInteractionDate(source.observedAt),
              href:savedEvidenceHref(item.relationshipId,source.id)}))}];
        })} />
      </section>

      <details className="ra-development-tools">
        <summary>Development tools</summary>
        <nav aria-label="Development experiments" className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/discover" className="ra-inline-link">Gmail discovery</Link>
          <Link href="/pilot" className="ra-inline-link">Fictional pilot</Link>
          <Link href="/real-pilot" className="ra-inline-link">Real-data pilot (not ready)</Link>
          <Link href="/gmail" className="ra-inline-link">Gmail proof of concept</Link>
        </nav>
      </details>
    </div>
  );
}

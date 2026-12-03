import Link from "next/link";
import HomeAttentionSection from "./home/HomeAttentionActions";
import { homeOpportunityToken } from "@/lib/home-opportunity-feedback";
import { homeAttentionReason, savedEvidenceHref } from "@/lib/attention-evidence";
import {
  homeInteractionDate, homeRelationshipDetail, orderHomeRelationships, selectHomeOpportunities,
} from "@/lib/home-view";
import { listRelationships } from "@/lib/relationship-store";
import { personInitials } from "@/lib/workspace-presentation";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const people = await listRelationships();
  const opportunities = selectHomeOpportunities(people, process.env.RELATIONSHIP_USER_LABEL ?? "Jason");
  const relationships = orderHomeRelationships(people);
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

      <section aria-labelledby="relationships-heading" className="ra-home-section">
        <div className="ra-section-heading">
          <h2 id="relationships-heading" className="ra-section-title">Your people</h2>
          <Link href="/relationships" className="ra-inline-link">Browse all <span aria-hidden="true">↗</span></Link>
        </div>
        <Link href="/relationships" className="ra-tile ra-network-tile">
          <span className="ra-network-count">{relationships.length}</span>
          <span className="ra-network-copy">
            <span className="ra-network-label">{relationships.length === 1 ? "Person" : "People"} in your network</span>
            <span className="ra-network-detail">Explore your directory and map</span>
          </span>
          <span aria-hidden="true" className="ra-tile-arrow">↗</span>
        </Link>
        {relationships.length ? (
          <ul className="ra-people-grid">
            {relationships.map((person) => {
              const detail = homeRelationshipDetail(person);
              const last = homeInteractionDate(person.lastInteractionAt);
              return (
                <li key={person.id}>
                  <Link href={"/relationships/" + encodeURIComponent(person.id)} className="ra-tile ra-person-tile">
                    <span aria-hidden="true" className="ra-avatar">{personInitials(person.personLabel)}</span>
                    <span className="ra-person-copy">
                      <span className="ra-person-name">{person.personLabel}</span>
                      {detail && <span className="ra-person-detail">{detail}</span>}
                      <span className="ra-person-recency">{last === "Not recorded" ? "Last contact not recorded" : "Last spoke " + last}</span>
                    </span>
                    <span aria-hidden="true" className="ra-tile-arrow">↗</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="ra-quiet-state">No relationships saved yet. Start by remembering a conversation above.</p>
        )}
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

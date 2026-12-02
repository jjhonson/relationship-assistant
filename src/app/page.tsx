import Link from "next/link";
import { dismissHomeOpportunity } from "./home/opportunity-actions";
import {
  homeInteractionDate, homeRelationshipDetail, orderHomeRelationships, selectHomeOpportunities,
  type HomeOpportunity,
} from "@/lib/home-view";
import { listRelationships } from "@/lib/relationship-store";
import { personInitials, splitHomeOpportunities } from "@/lib/workspace-presentation";

export const dynamic = "force-dynamic";

function OpportunityTile({ item, featured = false }: { item: HomeOpportunity; featured?: boolean }) {
  return (
    <li className={featured ? "ra-tile ra-opportunity ra-feature" : "ra-tile ra-opportunity ra-context-tile"}>
      <p className="ra-opportunity-label">{item.personLabel} · {item.kind === "commitment" ? "Your commitment" : "Catch up"}</p>
      <h3 className="ra-opportunity-title">{item.topic}</h3>
      <p className="ra-opportunity-context">{item.context}</p>
      {item.evidence.length > 0 && <details className="ra-evidence">
        <summary>Why this came to mind</summary>
        <ul className="mt-2 space-y-1.5">
          {item.evidence.map((source) => {
            const captureId = source.id.startsWith("capture:") ?
              source.id.slice("capture:".length) : null;
            return (
              <li key={source.id}>
                <span>{source.label} · {source.observedAt || "Date not recorded"}</span>
                {captureId && <>{" · "}<Link href={"/captures/" + encodeURIComponent(captureId)} className="ra-inline-link">Source</Link></>}
              </li>
            );
          })}
        </ul>
      </details>}
      <div className="ra-opportunity-actions">
        <Link href={"/relationships/" + encodeURIComponent(item.relationshipId)} className="ra-action-link">
          View relationship <span aria-hidden="true">↗</span>
        </Link>
        <form action={dismissHomeOpportunity.bind(null, item.relationshipId, item.basisId)}>
          <button type="submit" className="ra-quiet-button">Not relevant</button>
        </form>
      </div>
    </li>
  );
}

export default async function HomePage() {
  const people = await listRelationships();
  const opportunities = selectHomeOpportunities(people, process.env.RELATIONSHIP_USER_LABEL ?? "Jason");
  const relationships = orderHomeRelationships(people);
  const { featured, remaining } = splitHomeOpportunities(opportunities);

  return (
    <div className="ra-home">
      <section aria-labelledby="opportunities-heading" className="ra-home-section">
        <h2 id="opportunities-heading" className="ra-section-title">Worth your attention</h2>
        {featured ? (
          <ul className="ra-opportunity-grid">
            <OpportunityTile key={featured.id} item={featured} featured />
            {remaining.map(item => <OpportunityTile key={item.id} item={item} />)}
          </ul>
        ) : (
          <p className="ra-quiet-state">Nothing worth suggesting yet.</p>
        )}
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

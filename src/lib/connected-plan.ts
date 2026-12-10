import { createHash } from "node:crypto";
import type { PersonalMoment } from "./personal-moment";
import type { RelationshipRecord } from "./relationship-record";
import type { HomeOpportunity } from "./home-view";
import { supportsClaim } from "./source-observations";
import { validPastDate } from "./connection-journey";
import { captureLocalDay } from "./capture-calendar";

export function connectedPreview(env = process.env) {
  return env.NODE_ENV === "development" && env.RA_DATASET_MODE === "fictional" &&
    env.RA_STORAGE_BACKEND === "json" && env.RA_RELEASE_PREVIEW === "fictional" &&
    env.RA_CONNECTED_CONTEXT_FIXTURE === "yes";
}
export function requireConnectedPreview() {
  if (!connectedPreview()) throw Error("Available only in the isolated connected-context rehearsal.");
}
export type PlanDecision = "not-relevant" | "incorrect" | "later" | "acted";
export type HomePlan = {
  day: string;
  feedback?: { basis: string; decision: PlanDecision; day: string };
};
const dayMs = 86_400_000;
export function eligiblePlanDay(day: string, today: string) {
  return validPastDate(today,day) && validPastDate(day,day) && Date.parse(day)-Date.parse(today)<=14*dayMs;
}

// An intentionally closed judgment vocabulary. A city alone, a job title,
// an inferred home or a free-text similarity score cannot qualify a source.
const judgments = [
  {plan:/^(?:I am visiting Lisbon|I plan to visit Lisbon|My trip to Lisboa)[.!]?$/i,
    fact:"Maps step-free routes between Lisbon tram stops",
    headline:"Ask about getting around Lisbon", reason:"Their work mapping step-free tram routes could help you plan your visit."},
  {plan:/^(?:I am designing an audio workshop|I am planning a listening class)[.!]?$/i,
    fact:"Saves the complete photograph for after the listening exercise",
    headline:"A listening exercise for your workshop", reason:"Their practice of holding back the photograph gives listeners time to compare what they heard."},
] as const;
function eligibleEvidence(person:RelationshipRecord, factValue:string, today:string) {
  if (person.disposition!=="Relationship worth managing" || person.personLabelAuthority==="inferred-unverified" ||
      person.sources.length>256 || person.durableFacts.length>128) return;
  const known = new Map(person.sources.map(s=>[s.id,s]));
  const facts = person.durableFacts.filter(f=>f.category==="Work" && f.label==="Work experience");
  const candidates = facts.filter(f=>f.value===factValue && validPastDate(f.lastObservedAt,today) &&
    Date.parse(today)-Date.parse(f.lastObservedAt)<=180*dayMs).sort((a,b)=>b.lastObservedAt.localeCompare(a.lastObservedAt));
  for (const fact of candidates) {
    // Later work evidence may supersede the skill. Defer ambiguous changes to review.
    if (facts.some(f=>f.value!==factValue && (f.lastObservedAt>fact.lastObservedAt ||
        (f.lastObservedAt===fact.lastObservedAt && !f.sourceIds.some(id=>fact.sourceIds.includes(id))))) ||
        person.sources.some(s=>s.observedAt>=fact.lastObservedAt && [s.contactAssertion,...(s.contactAssertions??[])]
          .some(a=>a?.field==="Title" || a?.field==="Company"))) return;
    const source = person.sources.find(s=>!s.assumedMeetingYear && !s.uncertainInteractionDate && !s.speakerAttribution &&
      supportsClaim(fact,s,known) && ((s.source==="manual" && s.id.startsWith("pasted:") &&
        s.pastedObservations?.facts.some(row=>row.label===fact.label && row.value===fact.value)) ||
        (s.granola?.relationshipId===person.id && s.granola.spans.some(span=>span.factId===fact.id))));
    if (source) return {fact,source};
  }
}

export function selectPlanConnection(moments:PersonalMoment[], people:RelationshipRecord[], today:string): {item:HomeOpportunity|null;work:{people:number;judgments:number}} {
  const work={people:0, judgments:0};
  const quiet={item:null,work};
  // One most recently captured, still-authorized plan. Stop on a tie between
  // people, oversized networks or unsupported wording rather than guessing.
  const moment=moments.findLast(m=>m.homePlan && eligiblePlanDay(m.homePlan.day,today));
  if (!moment?.homePlan || people.length>250) return quiet;
  const rule=judgments.find(rule=>rule.plan.test(moment.description));
  if (!rule) return quiet;
  let winner:HomeOpportunity|null=null;
  for (const person of people) {
    work.people++;
    const evidence=eligibleEvidence(person,rule.fact,today);
    if (!evidence) continue;
    work.judgments++;
    if (winner) return quiet;
    const {fact,source}=evidence;
    const basis=createHash("sha256").update(JSON.stringify([moment.description,moment.homePlan.day,person.id,fact.value])).digest("hex");
    winner={kind:"plan-connection",id:moment.id,relationshipId:person.id,personLabel:person.personLabel,basisId:basis,
      observedAt:source.observedAt,topic:rule.headline,context:rule.reason,
      evidence:[{id:moment.id,label:moment.description+" · planned "+moment.homePlan.day,observedAt:captureLocalDay(moment.createdAt),
        href:"/moments#moment-"+encodeURIComponent(moment.id)},
        {id:source.id,label:source.label+" · "+fact.value,observedAt:source.observedAt,
         href:"/relationships/"+encodeURIComponent(person.id)+"?evidence="+encodeURIComponent(source.id)+"&claim="+encodeURIComponent("fact:"+fact.id)+"#saved-evidence"}]};
  }
  const feedback=moment.homePlan.feedback;
  if (winner && feedback?.basis===winner.basisId && (feedback.decision!=="later" ||
      Date.parse(today)-Date.parse(feedback.day)<3*dayMs)) return quiet;
  return {item:winner,work};
}

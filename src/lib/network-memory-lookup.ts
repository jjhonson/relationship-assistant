import { relationshipMemory } from "./relationship-overview";
import type { RelationshipRecord } from "./relationship-record";
import { memorySearchIntent } from "./network-query-intent";
import type { AnswerEvidence } from "./relationship-entry";

export function findNetworkMemories(query: NonNullable<ReturnType<typeof memorySearchIntent>>, people:readonly RelationshipRecord[], today:string) {
  const phrase = query.topic.toLowerCase();
  const term = new RegExp("(?:^|[^\\p{L}\\p{N}])" + phrase + "(?:$|[^\\p{L}\\p{N}])","iu");
  return people.flatMap(person => {
    const match = relationshipMemory(person,today).find(row => {
      if (!row.sourceId || row.section === "Earlier chapters" || /\b(?:not|never|isn[’\x27]t|doesn[’\x27]t|stopped|used to|no longer|hopes?|wants?|might|colleague|spouse|daughter|son|partner|sister|brother|friend|their team)\b/i.test(row.value)) return false;
      if (query.kind === "interest") return row.section === "Interests & activities" && term.test(row.label+" "+row.value);
      return row.section === "Work & projects" && /experience|project/i.test(row.label) && term.test(row.value) &&
        (query.leadership ? /^(?:(?:previously|formerly) )?(?:led|directed|managed)\b/i :
          /^(?:(?:previously|formerly) )?(?:led|directed|managed|supported|built|designed|worked on|contributed to|developed)\b/i).test(row.value);
    });
    if (!match) return [];
    const source = person.sources.find(s=>s.id===match.sourceId)!;
    const evidence: AnswerEvidence = {id:person.id+":"+match.id,relationshipId:person.id,label:person.personLabel,
      claimId:match.id,value:match.value,observedAt:match.date,status:query.kind === "interest" ? "Saved personal interest" : "Recorded project experience",
      sources:[{id:source.id,label:source.label,source:source.source,observedAt:source.observedAt}]};
    return [evidence];
  });
}

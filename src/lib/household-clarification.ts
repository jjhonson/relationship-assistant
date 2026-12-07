import type { DurableRelationshipFact, RelationshipRecord } from "./relationship-record";
import { validPastDate } from "./connection-journey";

const member = /^(?:household member|family member|household person)$/i;
const namePattern = /^[\p{Lu}][\p{L}\p{M}'’-]*(?: [\p{Lu}][\p{L}\p{M}'’-]*){0,2}$/u;
const rolePattern = /^(?:spouse|partner|child|parent|sibling|roommate|grandparent|grandchild)$/i;
const key = (text:string) => text.trim().toLowerCase();
export type HouseholdReview = {factId:string; name:string; role:string; priorSource:string};

/** Limit name resolution to one explicit, sourced household mention on this
 * record. Never associate another person's profile or match by first name. */
export function householdMembers(record:RelationshipRecord,today:string) {
  const known = new Map(record.sources.map(s=>[s.id,s]));
  const family = record.durableFacts.filter(f => f.category==="Family" && validPastDate(f.lastObservedAt,today) &&
    f.sourceIds.some(id => {
      const s = known.get(id);
      return s && !s.speakerAttribution && !s.uncertainInteractionDate && s.observedAt===f.lastObservedAt;
    }));
  const assertionSources = record.sources.filter(s=>s.source==="manual" && s.id.startsWith("household:") && validPastDate(s.observedAt,today));
  return family.flatMap(fact => {
    const name = fact.value.trim();
    if (!member.test(fact.label) || !namePattern.test(name) ||
        !fact.sourceIds.some(id => known.get(id)?.granola || (known.get(id)?.source==="manual" && id.startsWith("pasted:")))) return [];
    const same = family.filter(f => key(f.value)===key(name));
    if (same.filter(f => member.test(f.label)).length !== 1) return [];
    let confirmed:DurableRelationshipFact|undefined;
    let priorSource = "";
    for (const source of assertionSources) {
      const row = same.find(f => f.sourceIds.length===1 && f.sourceIds[0]===source.id && rolePattern.test(f.label));
      if (row) { confirmed=row; priorSource=source.id; }
    }
    if (!confirmed && same.some(f => f!==fact)) return [];
    return [{fact,name,confirmed,priorSource}];
  });
}

/** Suppress superseded observations only in current projections. The original
 * and each confirmation stay independently inspectable in dated evidence. */
export function currentFamilyFacts(record:RelationshipRecord,today:string) {
  const members = householdMembers(record,today);
  const hidden = new Set<string>();
  for (const {fact,name,confirmed} of members) {
    if (!confirmed) continue;
    hidden.add(fact.id);
    for (const f of record.durableFacts) if (f!==confirmed && f.category==="Family" && key(f.value)===key(name) &&
        f.sourceIds.some(id=>id.startsWith("household:"))) hidden.add(f.id);
  }
  return record.durableFacts.filter(f=>!hidden.has(f.id));
}

export function householdStatement(text:string) {
  const match = /^(?:actually,? )?([\p{L}\p{M}'’ -]+) is (?:their|his|her) ([a-z]+)[.!]?$/iu.exec(text.trim());
  if (!match || !rolePattern.test(match[2])) return null;
  return {name:match[1],role:key(match[2])};
}

export function householdProposal(record:RelationshipRecord,text:string,today:string):HouseholdReview|null {
  const statement = householdStatement(text);
  if (!statement) return null;
  const person = householdMembers(record,today).find(m=>key(m.name)===key(statement.name));
  return person ? {factId:person.fact.id,name:person.name,role:statement.role,priorSource:person.priorSource} : null;
}

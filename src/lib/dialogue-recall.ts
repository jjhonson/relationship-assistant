import type { RelationshipRecord } from "./relationship-record";
import { buildConnectionCandidates } from "./connection-subjects";
import { relationshipInteractionHistory } from "./relationship-overview";
import { personAnswerEvidence, type AnswerEvidence, type PersonEntryAnswer } from "./relationship-entry";
import { integrationTerm } from "./dialogue-intents";
import type { CaptureEvent } from "./capture";

export function localAnswer(message: string, evidence: AnswerEvidence[] = []): PersonEntryAnswer {
  return {state:"answer",message,evidence,offline:false,retainInput:false};
}

export function prepareConversation(person: RelationshipRecord, captures: CaptureEvent[], today: string) {
  const evidence: AnswerEvidence[] = [];
  const last = relationshipInteractionHistory(person,captures,[],today).find(item => item.countsAsContact);
  if (last) evidence.push({id:"last",label:"Last recorded contact",value:last.detail,observedAt:last.date,
    relationshipId:person.id,sources:[{label:last.label,source:"manual",observedAt:last.date,id:last.sourceId ?? last.id}]});
  const promises = buildConnectionCandidates(person,process.env.RELATIONSHIP_USER_LABEL ?? "Jason")
    .filter(item => item.kind === "commitment" && item.evidence.every(s => s.observedAt <= today));
  for (const item of promises.slice(0,2)) evidence.push({id:item.id,label:"Your recorded promise",value:item.description,
    observedAt:item.evidence.map(s=>s.observedAt).sort().at(-1)!,relationshipId:person.id,
    sources:item.evidence.map(s=>({...s,source:"manual"}))});
  const facts = personAnswerEvidence(person,today,"how we met family project interests");
  const relevant = facts.filter(fact => /shared|how we met|project|experience|interest|hobby|spouse|child|birthday/i.test(fact.label));
  for (const item of relevant.slice(0,2)) evidence.push({...item,relationshipId:person.id,status:"As recorded on "+item.observedAt});
  return localAnswer(evidence.length ? "For your conversation with "+person.personLabel+"." : "There is no dated conversation context to prepare from for "+person.personLabel+" yet.", evidence);
}

export function integrationMatches(people: RelationshipRecord[], today: string, leadersOnly: boolean) {
  const rows: AnswerEvidence[] = [];
  for (const person of people) {
    const examples = person.durableFacts.flatMap(fact => {
      if (fact.category !== "Work" || !/experience|project|integration|acquisition/i.test(fact.label) ||
          !integrationTerm.test(fact.value) || /\b(?:never|did not|didn't|not|wants?|hopes?|plans?|might|would|could|colleague|manager led)\b/i.test(fact.value)) return [];
      // Explicit activity in the person's own work memory. A title, desired
      // role, employer, or interest cannot establish project experience.
      const action = /^(?:(?:formerly|previously) )?(led|managed|directed|supported|assisted(?: with)?|contributed to)\b/i.exec(fact.value.trim());
      if (!action) return [];
      const led = /^(led|managed|directed)$/i.test(action[1]);
      if (leadersOnly && !led) return [];
      const sources = person.sources.filter(s => fact.sourceIds.includes(s.id) && s.observedAt === fact.lastObservedAt &&
        /^\d{4}-\d{2}-\d{2}$/.test(s.observedAt) && s.observedAt <= today && s.speakerAttribution !== "uncertain");
      if (!sources.length) return [];
      return [{led,row:{id:person.id+":"+fact.id,relationshipId:person.id,label:person.personLabel,value:fact.value,
        observedAt:fact.lastObservedAt,status: led ? "Recorded leadership experience" : "Adjacent experience · leadership unconfirmed",
        sources:sources.map(({id,label,source,observedAt})=>({id,label,source,observedAt}))}}];
    });
    const example = examples.sort((a,b)=>Number(b.led)-Number(a.led)||b.row.observedAt.localeCompare(a.row.observedAt))[0];
    if (example) rows.push(example.row);
  }
  return localAnswer(rows.length ? "I checked recorded acquisition-integration experience. Availability and interest in an introduction are unknown." :
    "I found no dated work evidence for that experience.",rows.slice(0,5));
}

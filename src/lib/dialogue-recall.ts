import type { RelationshipRecord } from "./relationship-record";
import { buildConnectionCandidates } from "./connection-subjects";
import { relationshipInteractionHistory } from "./relationship-overview";
import { personAnswerEvidence, type AnswerEvidence, type PersonEntryAnswer } from "./relationship-entry";
import { homeInteractionDate } from "./home-view";
import { integrationTerm } from "./dialogue-intents";
import type { CaptureEvent } from "./capture";

export function localAnswer(message: string, evidence: AnswerEvidence[] = []): PersonEntryAnswer {
  return {state:"answer",message,evidence,offline:false,retainInput:false};
}

export function prepareConversation(person: RelationshipRecord, captures: CaptureEvent[], today: string) {
  const evidence: AnswerEvidence[] = [];
  const lines: string[] = [];
  const sources = new Map(person.sources.map(source => [source.id, source]));
  const last = relationshipInteractionHistory(person, captures, [], today)
    .find(item => item.countsAsContact && !sources.get(item.sourceId ?? "")?.uncertainInteractionDate);
  if (last) {
    const source = sources.get(last.sourceId ?? "");
    lines.push("Your last saved contact with " + person.personLabel + " was " + homeInteractionDate(last.date) +
      (source?.assumedMeetingYear ? " (year inferred)." : "."));
    evidence.push({id:"last", label:"Last recorded contact", value:last.detail, observedAt:last.date, relationshipId:person.id,
      sources:[{id:last.sourceId, label:last.label, source:source?.source ?? "capture", observedAt:last.date,
        ...(last.captureId ? {href:"/captures/"+encodeURIComponent(last.captureId)} : {})}]});
  }
  const promises = buildConnectionCandidates(person, process.env.RELATIONSHIP_USER_LABEL ?? "Jason")
    .filter(item => item.kind === "commitment" && item.evidence.every(s => s.observedAt <= today))
    .slice(0, 2);
  if (promises.length) {
    const wording = promises.map(item => item.description.replace(/[.!]$/, "").replace(/^(Send|Book|Return|Share)\b/, verb => verb.toLowerCase()));
    lines.push("Your notes still list " + (wording.length === 1 ? "one open promise" : "two open promises") + ": " + new Intl.ListFormat("en").format(wording) + ".");
    for (const item of promises) evidence.push({id:item.id, label:"Your open promise", value:item.description,
      observedAt:item.evidence.map(s => s.observedAt).sort().at(-1)!, relationshipId:person.id,
      sources:item.evidence.map(s => ({...s,source:sources.get(s.id)!.source}))});
  }
  const facts = personAnswerEvidence(person, today, "how we met shared history interests projects");
  const context = facts.filter(item => /shared|how we met|project|experience|interest|hobby|spouse|child/i.test(item.label) &&
    item.sources.some(s => s.id && sources.get(s.id)?.speakerAttribution !== "uncertain" && !sources.get(s.id)?.uncertainInteractionDate));
  const shared = context.find(item => /how we met|shared history/i.test(item.label));
  const interest = context.find(item => /interest|hobby/i.test(item.label));
  const topics = [...new Set([shared, interest, ...context])].filter((item): item is AnswerEvidence => !!item);
  for (const item of topics.slice(0, 2)) {
    const day = homeInteractionDate(item.observedAt);
    const value = item.value.replace(/[.!]$/, "");
    if (item === shared && /^met (?:at|through|during|in) /i.test(value)) lines.push("You " + value[0].toLowerCase() + value.slice(1) + ".");
    else if (item === interest) lines.push("An interest in your notes from " + day + ": " + value + ".");
    else lines.push("From " + day + " (" + item.label + "): " + value + ".");
    evidence.push({...item,relationshipId:person.id});
  }
  if (!promises.length && !context.length) lines.push("I don’t have a specific topic or open promise to bring into your conversation with " + person.personLabel + " yet.");
  return localAnswer(lines.join("\n\n"), evidence);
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
  const count = rows.length === 1 ? "One person matches" : rows.length + " people match";
  const message = rows.length ? count + (leadersOnly ? " the leadership request." : " that experience.") +
    (rows.length > 5 ? " Showing five matches." : "") + " Current availability and willingness to help are unknown." :
    "I couldn’t find dated work experience matching that request.";
  return {...localAnswer(message, rows.slice(0,5)), peopleResult:true};
}

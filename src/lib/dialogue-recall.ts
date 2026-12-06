import type { RelationshipRecord } from "./relationship-record";
import { promiseActor } from "./commitment-evidence";
import { isConditionalIntention, isRoutineCourtesy } from "./contact-normalization";
import { validPastDate } from "./connection-journey";
import { conversationTakeaways } from "./conversation-takeaways";
import { relationshipInteractionHistory, relationshipMemory, portraitWording } from "./relationship-overview";
import type { AnswerEvidence, PersonEntryAnswer } from "./relationship-entry";
import { homeInteractionDate } from "./home-view";
import { integrationTerm } from "./dialogue-intents";
import type { CaptureEvent } from "./capture";

export function localAnswer(message: string, evidence: AnswerEvidence[] = []): PersonEntryAnswer {
  return {state:"answer",message,evidence,offline:false,retainInput:false};
}

function followUpQuestion(topic: string, state: string, observed: string, today: string) {
  if (/\b(?:trip|visit|travel|race|conference|vacation)\b/i.test(topic) && /\b(?:plan|planning|planned|plans|hopes?|scheduled)\b/i.test(state)) {
    // Date the event only when the wording links the timing to the plan.
    // A source or booking date can precede a trip that is still in the future.
    const dates = [...state.matchAll(/\b(?:for|on|starting|departing) (\d{4}-\d{2}-\d{2})\b/ig)];
    const allDates = state.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
    const day = dates.length === 1 && allDates.length === 1 ? dates[0][1] : "";
    let start = validPastDate(day,day) ? day : "", end = start;
    if (!start && !allDates.length && /\bnext month[.!]?$/i.test(state)) {
      const month = new Date(observed+"T00:00:00Z");
      start = new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+1,1)).toISOString().slice(0,10);
      end = new Date(Date.UTC(month.getUTCFullYear(),month.getUTCMonth()+2,0)).toISOString().slice(0,10);
    }
    if (end && end < today) return "Did the " + topic + " go ahead? How did it go?";
    if (start && start >= today) return "How are plans for the " + topic + " coming along?";
    return "How are things looking for the " + topic + "?";
  }
  return "How are things going with " + topic + "?";
}

export function prepareConversation(person: RelationshipRecord, captures: CaptureEvent[], today: string) {
  const evidence: AnswerEvidence[] = [];
  const lines: string[] = [];
  const sources = new Map(person.sources.map(source => [source.id, source]));
  const observations = relationshipMemory(person, today);
  const history = relationshipInteractionHistory(person, captures, [], today);
  const last = history.find(item => {
    if (!item.countsAsContact) return false;
    if (item.captureId) {
      const capture = captures.find(c => c.id === item.captureId);
      return capture?.status === "interpreted" && capture.people.every(p => p.relationshipId === person.id && p.resolution !== "needs-review");
    }
    const source = sources.get(item.sourceId ?? "");
    return source && !source.speakerAttribution && !source.uncertainInteractionDate &&
      conversationTakeaways(person,source).length > 0;
  });
  const shown = new Set<string>();
  if (last) {
    const source = sources.get(last.sourceId ?? "");
    const discussion = source ? conversationTakeaways(person,source)
      .filter(item => !/promise/i.test(item.label)).slice(0,2) : [];
    const detail = discussion.map(item => item.label + " · " + portraitWording(item.value)).join(". ");
    discussion.forEach(item => shown.add(item.value));
    lines.push("Your last substantive discussion on record with " + person.personLabel + " was " +
      homeInteractionDate(last.date) + (source?.assumedMeetingYear ? " (year inferred)." : ".") +
      (detail ? " " + detail : last.captureId ? " " + last.detail : ""));
    evidence.push({id:"last", label:"Last recorded contact", value:detail || last.detail, observedAt:last.date, relationshipId:person.id,
      sources:[{id:last.sourceId,label:last.label,source:source?.source ?? "capture",observedAt:last.date,
        ...(last.captureId ? {href:"/captures/"+encodeURIComponent(last.captureId)} : {})}]});
  }
  const promises = person.openLoops.flatMap((loop,index) => {
    const actor = promiseActor(loop.owner,person.personLabel);
    if (!actor || loop.status === "Unclear" || (!loop.userConfirmed &&
      (isRoutineCourtesy(loop.commitment) || isConditionalIntention(loop.commitment)))) return [];
    const support = loop.sourceIds.flatMap(id => {
      const s = sources.get(id);
      return s && !s.speakerAttribution && !s.uncertainInteractionDate && validPastDate(s.observedAt,today)
        ? [{id:s.id,label:s.label,source:s.source,observedAt:s.observedAt}] : [];
    }).sort((a,b) => b.observedAt.localeCompare(a.observedAt));
    return support.length ? [{actor, item:{id:"promise:"+index,label:actor === "user" ? "Your open promise" : person.personLabel + "’s open promise",
      value:loop.commitment, status:loop.status, observedAt:support[0].observedAt,relationshipId:person.id,sources:support}}] : [];
  });
  for (const actor of ["user","contact"]) {
    const open = promises.filter(p => p.actor === actor).slice(0,3).map(p => p.item);
    if (!open.length) continue;
    const wording = open.map(item => item.value.replace(/[.!]$/,"").replace(/^(Send|Book|Return|Share)\b/,verb => verb.toLowerCase()) +
      (item.status === "Overdue" ? " (recorded as overdue)" : ""));
    lines.push((actor === "user" ? "Your open promises" : person.personLabel + "’s open promises") + " · " + new Intl.ListFormat("en").format(wording) + ".");
    evidence.push(...open);
  }
  const sections = ["Looking ahead", "Shared history", "Family & life", "Work & projects", "Interests & activities"];
  const topics = sections.flatMap(section => observations.find(row => row.section === section && !shown.has(row.value)) ?? []).slice(0,3);
  for (const item of topics) {
    const source = sources.get(item.sourceId)!;
    lines.push(homeInteractionDate(item.date) + " · " + item.label + " · " + portraitWording(item.value));
    evidence.push({id:item.id,claimId:item.id, label:item.label, value:item.value, observedAt:item.date, relationshipId:person.id,
      sources:[{id:source.id,label:source.label,source:source.source,observedAt:source.observedAt}]});
  }
  const thread = observations.find(item => item.section === "Looking ahead");
  if (thread) lines.push("You could ask, “" + followUpQuestion(thread.label,thread.value,thread.date,today) + "”");
  if (!last && !promises.length && !topics.length) lines.push("I don’t have a specific topic or open promise to bring into your conversation with " + person.personLabel + " yet.");
  return localAnswer(lines.join("\n\n"), evidence);
}

export function integrationMatches(people: RelationshipRecord[], today: string, leadersOnly: boolean, limit = 5) {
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
    (rows.length > limit ? " Showing "+limit+" matches." : "") + " Current availability and willingness to help are unknown." :
    "I couldn’t find dated work experience matching that request.";
  return {...localAnswer(message, rows.slice(0,limit)), peopleResult:true};
}

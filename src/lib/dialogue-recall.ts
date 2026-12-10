import { selectPortrait } from "./portrait-selection";
import { relationshipVoice } from "./relationship-wording";
import { datedPlanWording, planFollowUp } from "./conversation-plans";
import type { RelationshipRecord } from "./relationship-record";
import { promiseActor } from "./commitment-evidence";
import { isConditionalIntention, isRoutineCourtesy } from "./contact-normalization";
import { validPastDate } from "./connection-journey";
import { conversationTakeaways } from "./conversation-takeaways";
import { undatedSourceWording, relationshipInteractionHistory, relationshipMemory } from "./relationship-overview";
import type { AnswerEvidence, PersonEntryAnswer } from "./relationship-entry";
import { homeInteractionDate } from "./home-view";
import { integrationTerm } from "./dialogue-intents";
import type { CaptureEvent } from "./capture";

export function localAnswer(message: string, evidence: AnswerEvidence[] = []): PersonEntryAnswer {
  return {state:"answer",message,evidence,offline:false,retainInput:false};
}

export type PreparationParagraph={text:string;evidence:AnswerEvidence[]};
export function prepareConversation(person: RelationshipRecord, captures: CaptureEvent[], today: string, context:PreparationParagraph[] = []) {
  const wording = relationshipVoice(person);
  const evidence: AnswerEvidence[] = context.flatMap(p=>p.evidence);
  const paragraphs=[...context];
  const add = (text:string, support:AnswerEvidence[]=[])=>{
    paragraphs.push({text,evidence:support});
    evidence.push(...support);
  };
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
    const detail = discussion.map(item => item.label + " · " + item.value).join(". ");
    discussion.forEach(item => shown.add(item.value));
    const opening="Your last substantive discussion on record with " + person.personLabel + " was " +
      homeInteractionDate(last.date) + (source?.assumedMeetingYear ? " (year inferred)." : ".") +
      (detail ? " " + detail : last.captureId ? " " + wording(last.detail) : "");
    add(opening,[{id:"last", label:"Last recorded contact", value:detail || last.detail, observedAt:last.date, relationshipId:person.id,
      sources:[{id:last.sourceId,label:last.label,source:source?.source ?? "capture",observedAt:last.date,
        ...(last.captureId ? {href:"/captures/"+encodeURIComponent(last.captureId)} : {})}]}]);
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
    const commitments = open.map(item => wording(item.value,actor === "user").replace(/[.!]$/,"").replace(/^(Send|Book|Return|Share)\b/,verb => verb.toLowerCase()) +
      (item.status === "Overdue" ? " (recorded as overdue)" : ""));
    add((actor === "user" ? "Your open promises" : person.personLabel + "’s open promises") + " · " + new Intl.ListFormat("en").format(commitments) + ".",open);
  }
  const sections = ["Looking ahead", "Shared history", "Family & life", "Work & projects", "Interests & activities"];
  const portrait = selectPortrait(observations);
  const displayMemory = (row:{id:string;value:string}) => wording(row.id.startsWith("thread:") ? datedPlanWording(row.value) : row.value);
  const topics = sections.flatMap(section => portrait.find(group => group.label===section)?.items.find(row => !shown.has(displayMemory(row))) ?? []).slice(0,2);
  for (const item of topics) {
    const source = item.sourceId ? sources.get(item.sourceId) : undefined;
    const lead=item.label==="Shared history" ? "A shared memory from " : "You recorded this on ";
    add(lead+homeInteractionDate(item.date)+" · "+wording(item.label)+" · "+displayMemory(item)+(source?"":" ("+undatedSourceWording+")"),[{id:item.id,claimId:item.id, label:item.label, value:item.value, observedAt:item.date, relationshipId:person.id,
      sources:source ? [{id:source.id,label:source.label,source:source.source,observedAt:source.observedAt}] : [], ...(source ? {} : {status:undatedSourceWording})}]);
  }
  const developments = observations.filter(item => item.sourceId && item.section === "Looking ahead");
  const events = [...developments,...observations.filter(item=>item.sourceId && item.category==="Thread" && item.section==="Earlier chapters")];
  const followUp = events.map(item => ({item,question:planFollowUp(item.label,item.value,sources.get(item.sourceId ?? "")?.assumedMeetingYear ? "" : item.date,today)})).find(row=>row.question);
  const question=followUp?.question;
  const latestTopic=sources.get(last?.sourceId ?? "")?.granola?.observations?.threads[0]?.topic;
  const follow = latestTopic ? sources.get(last?.sourceId ?? "") : sources.get((followUp?.item ?? developments[0])?.sourceId ?? "");
  const support:AnswerEvidence[]=follow ? [{id:"follow-up",label:"Follow-up topic",value:latestTopic??followUp?.item.value??"",relationshipId:person.id,observedAt:follow.observedAt,sources:[{id:follow.id,label:follow.label,source:follow.source,observedAt:follow.observedAt}]}] : [];
  if (latestTopic) add("You could ask, “Where do things stand with " + wording(latestTopic) + "?”",support);
  else if (question) add("You could ask, “" + wording(question) + "”",support);
  else if (developments[0]) add("You could ask, “How are things going with " + wording(developments[0].label) + "?”",support);
  if (!last && !promises.length && !topics.length) add("I don’t have a specific topic or open promise to bring into your conversation with " + person.personLabel + " yet.");
  return {...localAnswer(paragraphs.map(p=>p.text).join("\n\n"),evidence),paragraphs};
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
        validPastDate(s.observedAt,today) && !s.speakerAttribution && !s.uncertainInteractionDate);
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

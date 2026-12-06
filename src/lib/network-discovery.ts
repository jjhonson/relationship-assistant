import type { DialogueContext } from "./dialogue-intents";
import { integrationTerm, expertiseRequest } from "./dialogue-intents";
import { integrationMatches, localAnswer } from "./dialogue-recall";
import { memorySearchIntent } from "./network-query-intent";
import { parseNetworkRoleQuery, findNetworkRoleMatches } from "./network-role-lookup";
import { parseNetworkEmployerQuery, findNetworkEmployerMatches } from "./network-employer-lookup";
import { findNetworkMemories } from "./network-memory-lookup";
import { resolveNetworkRadiusQuery } from "./network-radius";
import { answerNetworkQuestion } from "./network-lookup";
import { validPastDate } from "./connection-journey";
import type { CityLookup } from "./geonames-lookup";
import type { RelationshipRecord } from "./relationship-record";
import type { AnswerEvidence } from "./relationship-entry";

type Search = NonNullable<DialogueContext["search"]>;
const fresh = {awaiting:"Find someone in my network" as const};
const reply = (message:string, dialogue:DialogueContext) => ({...localAnswer(message),dialogue});
const near = /^(?:(?:which|who) of (?:those|these)(?: people)?(?: (?:live|are))? )?(near|within) (.+)$/i;
const recently = /^(?:only |which of (?:those|these) (?:have i |did i )?)?(?:people (?:i|you) )?(?:seen|met|spoken to|contacted)(?: in)? (?:the )?(?:last|past) (\d{1,3}) days$/i;

function changedSearch(line:string, prior:Search): Search | null {
  if (/^(?:only|just) current(?: roles| titles| employers)?$/i.test(line)) return {...prior,currentOnly:true};
  if (/^(?:only (?:people who led|leaders)|just leaders|who led(?: it)?)$/i.test(line)) return {...prior,leadersOnly:true};
  const radius = near.exec(line);
  if (radius) return {...prior,radius:radius[1].toLowerCase()==="near" ? "Within 50 miles of "+radius[2] : "Within "+radius[2]};
  const days = recently.exec(line);
  if (days && Number(days[1])>0) return {...prior,recentDays:Number(days[1])};
  return null;
}

/** Re-evaluate the complete original criterion against current records on each turn.
 * Only the query and its filters travel in the working dialogue. */
export function networkDiscovery(text:string, people:RelationshipRecord[], today:string, context:DialogueContext|undefined, lookup:CityLookup) {
  const active = context?.network || context?.awaiting === fresh.awaiting;
  const line = text.trim().replace(/[.?]$/,"").trim();
  if (!line || line.length > 180 || /[\r\n]/.test(text)) return active ? reply("Ask one short network question.",fresh) : null;
  const prior = context?.search;
  let search = prior && typeof prior.query === "string" && prior.query.length <= 180 ? changedSearch(line,prior) : null;
  if (!search) {
    const combined = /^(.+?) (near|within) (.+)$/i.exec(line);
    const base = combined && (parseNetworkRoleQuery(combined[1]) || memorySearchIntent(combined[1]) || parseNetworkEmployerQuery(combined[1]));
    search = base ? {query:combined![1],radius:combined![2].toLowerCase()==="near" ?
      "Within 50 miles of "+combined![3] : "Within "+combined![3]} : {query:line};
  }
  const query = search.query;
  const dialogue = {network:"lookup" as const,search};
  const role = parseNetworkRoleQuery(query);
  const employer = parseNetworkEmployerQuery(query);
  const memory = memorySearchIntent(query);
  const integration = integrationTerm.test(query) && (active || expertiseRequest.test(query)) &&
    !/\b(?:except|without|not|never|near|within|only|licensed|fluent|available|willing)\b/i.test(query);
  let rows: AnswerEvidence[];
  let subject: string;
  if (integration) {
    const result = integrationMatches(people,today,!!search.leadersOnly,people.length);
    rows = result.evidence;
    subject = "acquisition integration";
  } else if (memory) {
    rows = findNetworkMemories({...memory,leadership:memory.leadership || !!search.leadersOnly},people,today);
    subject = memory.topic;
  } else if (employer && !("message" in employer)) {
    rows = findNetworkEmployerMatches(employer,people,today).filter(h=>!search.currentOnly || h.rank===0).map(h=>h.evidence);
    subject = employer.company;
  } else if (role && !("message" in role)) {
    const current = search.currentOnly || /\bcurrent\b/i.test(query);
    rows = findNetworkRoleMatches(role,people,today).filter(h=>!current || h.rank===0).map(h=>h.evidence);
    subject = role.role.title;
  } else {
    const answer = answerNetworkQuestion(query,people,today);
    if (answer) return {...answer,dialogue:active ? context ?? fresh : fresh};
    if (active) return reply("I couldn’t interpret that network filter. Try a title, a saved employer, or “Who enjoys skiing?”",context ?? fresh);
    return null;
  }
  if ((search.leadersOnly && !integration && memory?.kind!=="experience") ||
      (search.currentOnly && (integration || memory))) return reply("That filter needs evidence of a role or project leadership. Try a more specific question.",context ?? fresh);
  const notes = [];
  if (search.radius) {
    const ids = new Set(rows.map(r=>r.relationshipId));
    const radius = resolveNetworkRadiusQuery(search.radius,people.filter(p=>ids.has(p.id)),today,lookup);
    if (radius?.state !== "applied" || radius.criterion.kind!=="radius") return reply(
      radius?.state==="choose-city" ? radius.message+" "+radius.options.map(o=>o.label).join(" or ")+". Enter “near” and a qualified city." :
      radius?.state==="unsupported" ? radius.message : "Specify a city and distance.",{...dialogue,search:{...search,radius:undefined}});
    const allowed = new Set(radius.criterion.matches.map(m=>m.id));
    rows = rows.filter(r=>r.relationshipId && allowed.has(r.relationshipId));
    notes.push(radius.criterion.label+" (city centers). "+radius.criterion.unknownIds.length+" matching profiles lack a qualified home city.");
  }
  if (search.recentDays) {
    const dates = new Map(people.map(p=>[p.id,p.lastInteractionAt]));
    const unknown = rows.filter(r=>!validPastDate(dates.get(r.relationshipId!) ?? "",today)).length;
    rows = rows.filter(r=>{
      const day = dates.get(r.relationshipId!);
      return day && validPastDate(day,today) && Date.parse(today)-Date.parse(day) <= search.recentDays!*86400000;
    });
    notes.push("Contact in the last "+search.recentDays+" days. "+unknown+" matching profiles lack a contact date.");
  }
  const count = rows.length;
  const message = count ? (count===1?"One person matches":count+" people match")+" the saved evidence for "+subject+"." :
    "No supported matches for "+subject+" in these records.";
  if (integration) notes.push("Current availability and willingness to help are unknown.");
  if (count > 5) notes.push("Showing five of "+count+" matches.");
  return {...localAnswer(message,rows.slice(0,5)),peopleResult:true,note:notes.join(" "),dialogue};
}


import { statedTrip } from "./conversation-plans";
import type { InteractionExtraction } from "./relationship-record";

export type OwnerObservation = { kind: "Interest" | "Project" | "Analogy" | "Experience" | "Plan" | "Idea" | "Ambition"; value: string; correctedAt?: string };

// Capture a short attributed topic only. Quotation, subordinate clauses,
// qualifications and reported speech require richer interpretation.
function topic(value: string) {
  return /^[\p{L}][\p{L} -]{1,58}$/u.test(value) &&
    !/\b(?:if|but|or|said|says|thought|not|never|maybe|would|could|who|because|although|unless|instead|used to|did|didn|except|no longer|she|he|they|and I)\b/i.test(value);
}
const topicPatterns: Array<[OwnerObservation["kind"], RegExp]> = [
  ["Interest", /^I (?:enjoy|love) (.+)$/i],
  ["Project", /^I am (?:building|working on) (.+)$/i],
  ["Plan", /^I plan to (.+)$/i],
  ["Experience", /^I (led .+)$/i],
  ["Ambition", /^My ambition is to (.+)$/i],
  ["Idea", /^My idea is to (.+)$/i],
  ["Analogy", /^I compare (.+ to .+)$/i],
];

export const roleIntention = "Tell this person if I accept a new role";
export const roleEvent = "Accepted a new role";

// Deliberate, unqualified first-person reports. No inference from journal text.
export function reportsRoleAcceptance(text: string) {
  return /^(?:today[, ]+)?I(?:['’]ve| have)? (?:just )?accepted (?:a new (?:role|job|position)|(?:a|the) job offer)(?: today)?[.!]?$/i.test(text.trim());
}

export function ownerObservation(statement: string): OwnerObservation | null {
  const text = statement.trim().replace(/[.!]$/, "");
  if (/^I(?:['’]ll| will) let you know if I accept a new role$/i.test(text)) return {kind:"Plan",value:roleIntention};
  if (reportsRoleAcceptance(text)) return {kind:"Experience",value:roleEvent};
  for (const [kind, pattern] of topicPatterns) {
    const value = pattern.exec(text)?.[1];
    if (value && topic(value)) return {kind, value};
  }
  return null;
}

export function extractAttributedTurns(turns: string) {
  const owner: OwnerObservation[] = [];
  const extraction: InteractionExtraction = { summary: "", relationshipContexts: [], relationshipRoles: [], tags: [],
    durableFacts: [], activeThreads: [], openLoops: [], stewardshipOpportunities: [], unknowns: [] };
  // Keep examples and reported speech intact. Split ordinary sentence
  // boundaries only for the local grammar; the provider receives whole turns.
  const lines = turns.split("\n").flatMap(line => {
    const pair = /^(Me|Them): (.+)$/.exec(line);
    if (!pair || /["“”>]|\b(?:if|example|hypothetical|pretend|imagine|said|says|wrote|quoted|actually|correction|misspoke|no longer|used to)\b/i.test(pair[2])) return [line];
    return pair[2].split(/(?<=[.!?])\s+(?=[A-Z])/).map(sentence => pair[1] + ": " + sentence);
  });
  const qualified = new Set(lines.flatMap(line => {
    const match = /^(Me|Them): (?:Actually\b|Correction\b|I (?:was wrong|misspoke|no longer)\b|That was (?:wrong|an example))/.exec(line);
    return match ? [match[1]] : [];
  }));
  for (const line of lines) {
    const turn = /^(Me|Them): (.+)$/.exec(line);
    if (!turn || qualified.has(turn[1])) continue;
    const statement = turn[2].trim();
    if (turn[1] === "Me") {
      const observation = ownerObservation(statement);
      if (observation && !owner.some(item => item.kind === observation.kind && item.value === observation.value)) owner.push(observation);
      const promise = /^I(?:['’]ll| will) (send|book|return|share) (the [\p{L} -]+)\.?$/iu.exec(statement);
      if (promise && topic(promise[2]) && !/\b(?:when|after|before|and)\b/i.test(promise[2])) {
        extraction.openLoops.push({commitment:promise[1] + " " + promise[2],owner:"User",status:"Open"});
      }
      continue;
    }
    const text = statement.replace(/[.!]$/, "");
    const trip = statedTrip(statement);
    if (trip) extraction.activeThreads.push({existingThreadId:"",...trip,whyItMatters:"",nextChangeSignal:""});
    const facts: Array<[RegExp, string, InteractionExtraction["durableFacts"][number]["category"]]> = [
      [/^My spouse(?:'s|’s) name is (.+)$/i, "Spouse", "Family"],
      [/^My child(?:'s|’s) name is (.+)$/i, "Child", "Family"],
      [/^I enjoy (.+)$/i, "Interest", "Interest"],
      [/^I live in (.+)$/i, "Home city", "Location"],
      [/^I work at (.+)$/i, "Company", "Work"],
      [/^I ((?:led|supported|managed) .+)$/i, "Project experience", "Work"],
    ];
    for (const [pattern, label, category] of facts) {
      const value = pattern.exec(text)?.[1];
      if (value && topic(value)) extraction.durableFacts.push({existingFactId:"", category, label, value});
    }
  }
  return { owner: owner.slice(0, 12), extraction };
}

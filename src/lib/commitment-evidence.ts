import { introducedEmail } from "./conversational-capture";
import { userOwnsCommitment } from "./connection-subjects";
import { parseMeetingExport } from "./meeting-export";
import { unquotedMessageText } from "./message-text";

type Actor = "user" | "contact";
type Statement = { actor: Actor; text: string; line: string; directMail?: true };
export type CompletionCandidate = {
  token: string; commitment: string; owner: string; latestPromiseDay: string; withdrawn?: boolean;
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
const actions: Record<string, string> = {
  send: "send", sent: "send", share: "share", shared: "share", email: "email", emailed: "email",
  submit: "submit", submitted: "submit", book: "book", booked: "book",
  schedule: "schedule", scheduled: "schedule", return: "return", returned: "return",
  finish: "finish", finished: "finish", complete: "complete", completed: "complete",
};

function actionKey(verb: string, object: string) {
  const noun = normalize(object).replace(/^(?:the|a|an) /, "").replace(/^requested /, "");
  // Keep modifiers, recipients and compound deliverables intact. Pronouns
  // alone cannot identify which earlier promise a speaker means.
  if (!noun || /^(?:it|this|that|them|something|everything|one)$/.test(noun)) return null;
  return actions[verb.toLowerCase()] + ":" + noun;
}

export function promiseActionKey(commitment: string) {
  const match = /^(?:(?:i will|i['’]ll|to) )?(send|share|email|submit|book|schedule|return|finish|complete) (.+?)\.?$/i.exec(commitment.trim());
  return match && actionKey(match[1], match[2]);
}

export function promiseActor(owner: string, person: string): Actor | null {
  const label = normalize(owner);
  if (/^(?:user|you|me|i|owner)$/.test(label)) return "user";
  if (userOwnsCommitment(label, process.env.RELATIONSHIP_USER_LABEL ?? "Jason")) {
    return label === normalize(person) || label === normalize(person).split(" ")[0] ? null : "user";
  }
  return label === normalize(person) ? "contact" : null;
}

export function promiseOwnerLabel(owner: string, person: string) {
  return promiseActor(owner, person) === "user" ? "You" : owner;
}

function mailStatements(body: string, actor: Actor, person: string): Statement[] {
  const lines = unquotedMessageText(body).body.split("\n").map(line => line.trim()).filter(Boolean);
  // A standalone authored report can be attributed from the agreed direction.
  // Leave inline quotes, summaries, corrections, signatures and multi-part
  // accounts unresolved unless their authorship and extent are equally clear.
  if (actor === "user" && lines.length && /^(?:hi|hello|dear) /i.test(lines[0])) {
    const addressee = normalize(lines[0].replace(/^(?:hi|hello|dear) /i, "").replace(/[,!]$/, ""));
    if (addressee !== normalize(person) && addressee !== normalize(person).split(" ")[0]) return [];
    lines.shift();
  }
  const substantive = lines.filter(line => !/^(?:hi|hello|thanks|thank you)[!, .]*$/i.test(line));
  if (substantive.length !== 1) return [];
  return [{ actor, text: substantive[0], line: substantive[0], directMail: true }];
}

function pastedStatements(raw: string, person: string): Statement[] {
  const email = introducedEmail(raw);
  if (email) {
    if (normalize(email.counterparty) !== normalize(person)) return [];
    return mailStatements(raw.trim().split(/\r?\n/).slice(1).join("\n"), email.direction === "sent" ? "user" : "contact", person);
  }

  const meeting = parseMeetingExport(raw);
  if (meeting && (meeting.participants.length > 2 || (meeting.participants.length === 2 &&
      !meeting.participants.some(name => normalize(name) === normalize(person))))) return [];
  const lines = (meeting?.body ?? raw).trim().split(/\r?\n/).filter(line => line.trim());
  const statements: Statement[] = [];
  const speakers = new Set<string>();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const turn = /^([^:]{1,100}):\s+([^:]+)$/.exec(line);
    if (!turn) return [];
    const label = normalize(turn[1]);
    const actor = label === "me" || label === "i" ? "user" :
      label === "them" ? "contact" : promiseActor(label, person);
    // Context in a different turn can date, qualify or contradict a literal quote.
    if (!actor || /\b(?:actually|correction|mistaken|instead|wrong|except|not|never|only|partial|partly|half|draft|ago|last (?:week|month|year)|back then|in (?:19|20)\d{2}|didn['’]t)\b/i.test(turn[2])) return [];
    speakers.add(label);
    statements.push({ actor, text: turn[2].trim(), line });
  }
  if (speakers.size > 2 || (speakers.has("them") && !statements.some(s => s.actor === "user"))) return [];
  return statements;
}

function performedAction({text, directMail}: Statement) {
  // Direct delivery requires an actual in-body link. No attachment or link
  // is retrieved and the report does not establish a read or reply.
  if (directMail) {
    const link = /^Here (?:is|are) (?:the )?([\p{L}\p{N} '’-]+): https?:\/\/[^\s<>]+$/iu.exec(text);
    if (link) return { key: actionKey("send", link[1]), yesterday: false };
  }
  const report = /^I (?:have |just )?(sent|shared|emailed|submitted|booked|scheduled|returned|finished|completed) (?:you )?([\p{L}\p{N} '’-]+?)(?: (today|this morning|yesterday))?[.!]?$/iu.exec(text);
  return report && { key: actionKey(report[1], report[2]), yesterday: report[3]?.toLowerCase() === "yesterday" };
}

function supportedTokens(statements: Statement[], person: string, day: string,
  candidates: CompletionCandidate[], cited?: Map<string, Set<string>>) {
  const accepted = new Set<string>();
  for (const statement of statements) {
    const action = performedAction(statement);
    if (!action?.key) continue;
    // An email can fulfill a promise to share something. A claim that it
    // was shared does not establish the specific promised email delivery.
    const [verb, noun] = action.key.split(":");
    const verbs = verb === "email" ? ["email", "send", "share"] : verb === "send" ? ["send", "share"] : [verb];
    const keys = new Set(verbs.map(value => value + ":" + noun));
    const matches = candidates.filter(c => promiseActor(c.owner, person) === statement.actor &&
      keys.has(promiseActionKey(c.commitment) ?? ""));
    if (matches.length !== 1) continue;
    const candidate = matches[0];
    const actionDay = action.yesterday
      ? new Date(Date.parse(day + "T00:00:00Z") - 86400000).toISOString().slice(0, 10) : day;
    if (candidate.latestPromiseDay >= actionDay) continue;
    const quotes = cited?.get(candidate.token);
    // Withdrawn outcomes stay out of the model request. For those, accept a
    // standalone authored report or a speaker turn with only acknowledgments.
    const supported = candidate.withdrawn
      ? statements.every(other => other === statement || /^(?:thanks|thank you|ok|okay)[.!]?$/i.test(other.text))
      : quotes?.has(statement.text) || quotes?.has(statement.line);
    if (!cited || supported) accepted.add(candidate.token);
  }
  return [...accepted];
}

/** The selected two-party transcript has already passed Granola speaker review.
 * Use the same authored-action checks locally, without sending old promises to a model. */
export function reviewedMeetingCompletionTokens(raw: string, person: string, day: string, candidates: CompletionCandidate[]) {
  return supportedTokens(pastedStatements(raw, person), person, day, candidates.filter(c => !c.withdrawn));
}

export function pastedCompletionTokens(raw: string, person: string, day: string,
  candidates: CompletionCandidate[], proposals: unknown) {
  if (!candidates.length) return [];
  const cited = new Map<string, Set<string>>();
  for (const item of Array.isArray(proposals) && proposals.length <= 50 ? proposals : []) {
    if (typeof item?.token !== "string" || typeof item.evidence !== "string" || item.evidence.length > 500) continue;
    const quotes = cited.get(item.token) ?? new Set<string>();
    quotes.add(item.evidence);
    cited.set(item.token, quotes);
  }
  return supportedTokens(pastedStatements(raw, person), person, day, candidates, cited);
}

export function gmailCompletionTokens(body: string, direction: "sent" | "received", person: string,
  day: string, candidates: CompletionCandidate[]) {
  return supportedTokens(mailStatements(body, direction === "sent" ? "user" : "contact", person), person, day, candidates);
}

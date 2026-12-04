import { introducedEmail } from "./conversational-capture";
import { parseMeetingExport } from "./meeting-export";
import { unquotedMessageText } from "./message-text";

type Actor = "user" | "contact";
type Statement = { actor: Actor; text: string; line: string; directMail?: true };
export type CompletionCandidate = {
  token: string; commitment: string; owner: string; latestPromiseDay: string;
};

const normalize = (value: string) => value.trim().toLowerCase().replace(/\s+/g, " ");
const actions: Record<string, string> = {
  send: "send", sent: "send", share: "send", shared: "send", email: "send", emailed: "send",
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
  if (/^(?:user|you|me|i|owner)$/i.test(owner.trim())) return "user";
  return normalize(owner) === normalize(person) ? "contact" : null;
}

function mailStatements(body: string, actor: Actor): Statement[] {
  const lines = unquotedMessageText(body).body.split("\n").map(line => line.trim()).filter(Boolean);
  // A standalone authored report can be attributed from the agreed direction.
  // Leave inline quotes, summaries, corrections, signatures and multi-part
  // accounts unresolved unless their authorship and extent are equally clear.
  const substantive = lines.filter(line => !/^(?:hi|hello|thanks|thank you)[!, .]*$/i.test(line));
  if (substantive.length !== 1) return [];
  return [{ actor, text: substantive[0], line: substantive[0], directMail: true }];
}

function pastedStatements(raw: string, person: string): Statement[] {
  const email = introducedEmail(raw);
  if (email) {
    if (normalize(email.counterparty) !== normalize(person)) return [];
    return mailStatements(raw.trim().split(/\r?\n/).slice(1).join("\n"), email.direction === "sent" ? "user" : "contact");
  }

  const meeting = parseMeetingExport(raw);
  if (meeting && meeting.participants.length > 2) return [];
  const lines = (meeting?.body ?? raw).trim().split(/\r?\n/).filter(line => line.trim());
  const statements: Statement[] = [];
  const speakers = new Set<string>();
  for (const rawLine of lines) {
    const line = rawLine.trim();
    const turn = /^([^:]{1,100}):\s+([^:]+)$/.exec(line);
    if (!turn) return [];
    const label = normalize(turn[1]);
    const actor = label === "me" || label === "i" ? "user" :
      label === "them" || label === normalize(person) ? "contact" : null;
    if (!actor || /\b(?:actually|correction|mistaken|instead|wrong|except|not|didn['’]t)\b/i.test(turn[2])) return [];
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
    const matches = candidates.filter(c => promiseActor(c.owner, person) === statement.actor &&
      promiseActionKey(c.commitment) === action.key);
    if (matches.length !== 1) continue;
    const candidate = matches[0];
    const actionDay = action.yesterday
      ? new Date(Date.parse(day + "T00:00:00Z") - 86400000).toISOString().slice(0, 10) : day;
    if (candidate.latestPromiseDay >= actionDay) continue;
    const quotes = cited?.get(candidate.token);
    if (!cited || quotes?.has(statement.text) || quotes?.has(statement.line)) accepted.add(candidate.token);
  }
  return [...accepted];
}

export function pastedCompletionTokens(raw: string, person: string, day: string,
  candidates: CompletionCandidate[], proposals: unknown) {
  if (!Array.isArray(proposals) || !proposals.length || proposals.length > 50 || !candidates.length) return [];
  const cited = new Map<string, Set<string>>();
  for (const item of proposals) {
    if (typeof item?.token !== "string" || typeof item.evidence !== "string" || item.evidence.length > 500) continue;
    const quotes = cited.get(item.token) ?? new Set<string>();
    quotes.add(item.evidence);
    cited.set(item.token, quotes);
  }
  return supportedTokens(pastedStatements(raw, person), person, day, candidates, cited);
}

export function gmailCompletionTokens(body: string, direction: "sent" | "received", person: string,
  day: string, candidates: CompletionCandidate[]) {
  return supportedTokens(mailStatements(body, direction === "sent" ? "user" : "contact"), person, day, candidates);
}

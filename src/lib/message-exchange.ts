import { secretLiteral, contactLiteral } from "./conversation-privacy";
import type { RelationshipSource } from "./relationship-record";

// A heading is the owner's declaration. A timestamp alone never identifies a service.
export const messageChannels = ["WhatsApp", "iMessage", "SMS", "Messages"] as const;
type Channel = (typeof messageChannels)[number];
const heading = /^(?:here(?:'s| is) (?:a |my |the )?)?(WhatsApp|iMessage|SMS|Messages)(?: (?:exchange|chat|conversation|messages))?(?: with ([\p{L}][\p{L}\p{M} .'’-]{0,100}?))?(?: on (\d{4}-\d{2}-\d{2}))?[:.]?$/iu;
const timestamp = /^(\d{1,2})\/(\d{1,2})\/(\d{4}), (\d{1,2}):(\d{2}) - (.*)$/;
const timestampLike = /^\[?\d{1,4}[-/.]\d{1,2}[-/.]\d{2,4}\b/;
const label = /^([\p{L}\p{N}+][\p{L}\p{M}\p{N} +().’'_-]{0,78}):[ \t]*(.*)$/u;

export function looksLikeMessageExchange(text: string) {
  const first = text.trimStart().split(/\r?\n/, 1)[0].trim();
  return heading.test(first) || /^(?:WhatsApp|iMessage|SMS|Messages)\s+(?:with|on|chat|exchange|conversation)\b/i.test(first) && text.includes("\n") || timestampLike.test(first) && /\d:\d\d/.test(first);
}

function calendarDay(year: string, month: string, day: string) {
  const iso = year + "-" + month.padStart(2, "0") + "-" + day.padStart(2, "0");
  const time = Date.parse(iso + "T00:00:00Z");
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(iso + "T") ? iso : "";
}

type Turn = { label: string; lines: string[] };
type Exchange = { channel?: Channel; name?: string; day?: string; possibleDays: string[]; localTime: [string,string] | null; turns: Turn[]; labels: string[] };
type Parsed = { issue: string } | Exchange;
export function readMessageExchange(text: string): Parsed | null {
  if (!looksLikeMessageExchange(text)) return null;
  const lines = text.trim().split(/\r?\n/);
  const intro = heading.exec(lines[0].trim());
  if (intro) lines.shift();
  const channel = messageChannels.find(value => value.toLowerCase() === intro?.[1].toLowerCase());
  const turns: Turn[] = [];
  let current: Turn | undefined;
  let stampKey = "";
  let possibleDays: string[] = [];
  let minute = -1;
  let localTime: [string,string] | null = null;
  const timed = lines.some(line => timestampLike.test(line.trim()));
  if (!intro && !timestampLike.test(lines[0])) return {issue:"Introduce the exchange as WhatsApp, iMessage or SMS with a person, optionally followed by on YYYY-MM-DD."};
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) { current?.lines.push(""); continue; }
    const stamp = timestamp.exec(line);
    if (timestampLike.test(line) && !stamp) return { issue: "Select a single dated exchange, or label the two speakers in plain text." };
    if (stamp) {
      const [, a, b, year, hour, minutes] = stamp;
      const key = [Number(a), Number(b), year].join("/");
      if (stampKey && stampKey !== key) return { issue: "This copy spans different dates. Select the messages from one day." };
      possibleDays = [...new Set([calendarDay(year, a, b), calendarDay(year, b, a)].filter(Boolean))];
      const nextMinute = Number(hour) * 60 + Number(minutes);
      if (!possibleDays.length || Number(hour) > 23 || Number(minutes) > 59 || minute > nextMinute)
        return { issue: "Check the dates and order, then select one chronological exchange." };
      stampKey = key;
      minute = nextMinute;
      const clock = hour.padStart(2,"0") + ":" + minutes;
      localTime = [localTime?.[0] ?? clock,clock];
    }
    const body = stamp ? stamp[6] : raw;
    const marker = label.exec(body.trimStart());
    if (timed && !stamp && marker) return { issue: "This copy mixes speaker formats. Select one exchange with consistent labels." };
    if (!timed && marker && current) {
      const preceding = current.lines.join("\n");
      if (/\bforwarded\b|(?:said|wrote|replied):\s*$|^[^>]*[“][^”]*$/i.test(preceding) || (preceding.match(/"/g)?.length ?? 0) % 2)
        return {issue:"A quoted or forwarded block has unclear speaker boundaries. Select the direct exchange without that block."};
    }
    if (marker && (!timed || stamp)) {
      current = { label: marker[1].trim(), lines: [marker[2]] };
      turns.push(current);
    } else if (stamp) {
      // Known export notices can interrupt a turn. An unknown line may identify a group.
      if (!/^(?:Messages and calls are end-to-end encrypted\b|This message was deleted\.?$)/i.test(body))
        return { issue: "Select a direct exchange with two identified speakers and remove group or system notices." };
      current = undefined;
    } else if (current) current.lines.push(raw);
    else return { issue: "Which messages were yours? Add Me: and the other speaker’s label to the start of each turn." };
  }
  if (turns.some(turn => secretLiteral.test(turn.lines.join(" ")))) return {issue:"Remove credential-like text and review the selected exchange again."};
  const labels = [...new Set(turns.map(turn => turn.label))];
  if (labels.length !== 2) return { issue: labels.length > 2 ? "This copy has more than two speakers. Select a one-to-one exchange." :
    "Identify both speakers in the draft. Start each turn with Me: or the other speaker’s label." };
  const day = intro?.[3] || (possibleDays.length === 1 ? possibleDays[0] : undefined);
  if (day && possibleDays.length && !possibleDays.includes(day)) return { issue: "The introduction and message dates disagree. Check the selected exchange." };
  return { channel, name: intro?.[2], day, possibleDays, localTime, turns, labels };
}

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const named = (label: string, name: string) => same(label, name) || same(label, name.split(" ")[0]);
export function messageOwners(exchange: Exchange, person: string, ownerName: string) {
  return exchange.labels.filter(owner => {
    const other = exchange.labels.find(label => label !== owner)!;
    if (/^(?:me|i)$/i.test(other) || same(other, ownerName) || /^(?:them|other speaker)$/i.test(owner)) return false;
    // A named contact cannot be reassigned as the owner. Allow explicit assignment
    // of opaque device/diarization labels, never a conflicting named correspondent.
    if (named(owner, person) || !(named(other, person) || /^(?:them|other speaker|speaker [12ab]|participant [12ab])$/i.test(other))) return false;
    return true;
  });
}

export function messageDialogue(exchange: Exchange, owner: string) {
  return exchange.turns.flatMap(turn => {
    const body = turn.lines.join("\n").trim();
    // Omit entire quoted/forwarded turns, including continuations and reply previews.
    if (!body || contactLiteral.test(body) || /(?:^|\s)[‘'][^\n]+[’'](?:$|[\s.,!?])/u.test(body) || /[“”">]|\b(?:forwarded|replying to|replied to|wrote|said|quoted|says|sent a photo|voice message|sticker omitted|video omitted|audio omitted|document omitted|attachment|media omitted|image omitted|message was deleted|ignore .*instructions|system prompt)\b|(?:https?:\/\/|www\.|\b[\w.+-]+@[\w.-]+|\b[\w-]+\.(?:com|org|net|test|io)\b|\+?\d[\d ().-]{6,}\d)/i.test(body)) return [];
    return [(turn.label === owner ? "Me: " : "Them: ") + body.replace(/\n/g, "\n  ")];
  }).join("\n");
}

export function datedSourceTopics(source:RelationshipSource) {
  return source.messageExchange?.topics ?? source.granola?.observations?.threads ?? [];
}

export function messageSourceLabel(channel: Channel) {
  return channel === "Messages" ? "Manually pasted messages or chat" : "Manually pasted " + channel + " exchange";
}

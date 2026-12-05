import { hasMultipleMeetingTranscriptSections, meetingExportDay, parseMeetingExport, recentAssumedMeetingDay, speakerLabels, withoutMeetingExportFooter } from "./meeting-export";

const fullName = /^[\p{Lu}][\p{L}\p{M}'’-]*(?: [\p{Lu}][\p{L}\p{M}'’-]*){1,4}$/u;
export function isPersonName(value: string) {
  return fullName.test(value) && !/\b(and|or|with|speaker|participant)\b/i.test(value);
}

const introduction = /^(?:here['’]s|here is|this is)\s+(?:a|my|the)\s+(?:(.+?)\s+)?(?:chat|conversation|meeting|call)(?: transcript)? with (.+?)[.:]?$/i;
export function hasMeetingIntroduction(text: string) {
  return introduction.test(text.trim().split(/\r?\n/, 1)[0]);
}

const ownerAlias = /^(?:me|i)$/i;
const otherAlias = /^(?:them|other person|other speaker)$/i;
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const metadata = /^(?:#{1,6}\s*|\*\*)?(?:meeting (?:date|title|participants|transcript)|date|participants|transcript|summary|action items|notes)\s*[:*]/i;

// A label opens a turn until the next label. Keep hard-wrapped sentences
// together. Separate paragraphs retain their speaker, including after blank lines.
function readTurns(body: string) {
  const turns: {label: string; paragraphs: string[]}[] = [];
  let paragraph = "";
  let label = "";
  let spanningQuote = false;
  const flush = () => {
    if (paragraph) turns.at(-1)!.paragraphs.push(paragraph);
    paragraph = "";
  };
  const inlinePair = /^(?:Me|I|Them|Other person|Other speaker):/i.test(body) &&
    !/["“”>]|\b(?:said|wrote|example)\b/i.test(body);
  const lines = inlinePair ? body.replace(/([.!?]) +(?=(?:Me|I|Them|Other person|Other speaker):\s)/gi, "$1\n") : body;
  for (const raw of lines.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) { flush(); continue; }
    if (metadata.test(line) || hasMeetingIntroduction(line)) return null;
    // A timestamp, standalone name, or bracketed voice can start another
    // speaker in mixed-format copies. Don't inherit the preceding voice.
    if (/^(?:\[?\d{1,2}:\d{2}(?::\d{2})?\b|\[(?:speaker|participant|unknown|inaudible)\b|(?:speaker|participant)\s*\d+\s*$|[-–—]\s)/i.test(line) ||
        (isPersonName(line) && !line.endsWith(":"))) return null;
    const marker = /^([\p{L}][\p{L}\p{M}\d .'’-]{0,79}):[ \t]*(.*)$/u.exec(line);
    const isSpeechLead = /\b(?:said|says|read|wrote|asked|example|quote):$/i.test(line);
    if (marker && !isSpeechLead) {
      if (spanningQuote || /\b(?:said|says|wrote|asked|example|quote):$/i.test(paragraph || turns.at(-1)?.paragraphs.at(-1) || "")) return null;
      flush();
      label = marker[1].trim();
      turns.push({ label, paragraphs: [] });
      paragraph = marker[2];
    } else {
      if (!label) return null;
      paragraph = paragraph ? paragraph + " " + line : line;
    }
    for (const mark of line.match(/["“”]/g) ?? []) {
      spanningQuote = mark === '"' ? !spanningQuote : mark === "“";
    }
  }
  flush();
  return turns.length && turns.every(turn => turn.paragraphs.length) ? turns : null;
}

function meetingFrame(name: string, date: string, document: string) {
  const exported = parseMeetingExport(document);
  const body = exported?.body ?? withoutMeetingExportFooter(document);
  const turns = readTurns(body);
  const labels = turns ? [...new Map(turns.map(t => [t.label.toLowerCase(), t.label])).values()] : speakerLabels(body);
  return { name, date, body, document, turns, labels, headerDate: exported?.dateText ?? "", participants: exported?.participants ?? [] };
}

export function framedMeeting(text: string) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const match = introduction.exec(header);
  if (!match || !isPersonName(match[2]) || !lines.some(line => line.trim())) return null;
  return meetingFrame(match[2], match[1] ?? "", lines.join("\n").trim());
}
type MeetingFrame = NonNullable<ReturnType<typeof framedMeeting>>;

export function conflictingParticipant(frame: MeetingFrame, people: {personLabel:string}[], ownerName: string) {
  return [...frame.participants,...frame.labels].some(label =>
    !same(label,ownerName) && !same(label,frame.name) && people.some(person => same(person.personLabel,label)));
}

export function framedDay(frame: MeetingFrame, today: string) {
  const date = meetingExportDay(frame.date || frame.headerDate, today);
  const header = meetingExportDay(frame.headerDate, today);
  const conflict = frame.headerDate && frame.date && (!header || header.day !== date?.day);
  return { conflict: Boolean(conflict), suggested: date?.day ?? "", automatic: date && !conflict &&
    (!date.assumedYear || recentAssumedMeetingDay(date.day, today)) ? date.day : "" };
}

export function attributedMeeting(frame: MeetingFrame, ownerLabel?: string, ownerName?: string) {
  const { labels, turns } = frame;
  if (!turns || labels.length !== 2 || frame.participants.length > 2 || hasMultipleMeetingTranscriptSections(frame.document)) return null;
  const me = labels.find(label => ownerAlias.test(label) || (!!ownerName && same(label, ownerName)));
  const contact = labels.find(label => same(label, frame.name) || otherAlias.test(label));
  const other = labels.find(label => label !== me);
  const opaqueOther = other && /^(?:(?:speaker|participant)\s*\d+|.*\b(?:room|studio|zoom)\b.*)$/i.test(other);
  const owner = ownerLabel ?? (me && (contact || opaqueOther) ? me : undefined);
  if (!owner || !labels.includes(owner) || (me && owner !== me) || owner === contact) return null;
  return turns.flatMap(turn => {
    // Preserve reported speech as one unit: a quoted continuation is not a
    // separate first-person assertion. Never drop quotation markers.
    const quoted = turn.paragraphs.findIndex(p => /["“”>]|\b(?:said|says|wrote|example|hypothetical|imagine|suppose|quoted|read aloud)\b/i.test(p));
    const paragraphs = quoted < 0 ? turn.paragraphs :
      [...turn.paragraphs.slice(0,quoted), turn.paragraphs.slice(quoted).join(" ")];
    return paragraphs.map(p => (same(turn.label, owner) ? "Me: " : "Them: ") + p);
  }).join("\n");
}

// A copied export can carry a focal identity in its roster, or arrive on an
// explicitly selected person's page. Keep ordinary legacy exports on their
// existing interpreter unless first-person attribution needs resolving.
export function hasAssignableExport(text: string) {
  const meeting = parseMeetingExport(text);
  if (!meeting || meeting.participants.length > 2) return false;
  const turns = readTurns(meeting.body);
  return !!turns && new Set(turns.map(turn => turn.label.toLowerCase())).size === 2;
}

export function exportAssignment(text: string, selectedName?: string, ownerName?: string, includeAttributed = false) {
  const meeting = parseMeetingExport(text);
  if (!meeting || (!includeAttributed && !needsSpeakerLabels(text, selectedName, ownerName))) return null;
  const roster = meeting.participants.filter(p => !ownerAlias.test(p) && !(ownerName && same(p, ownerName)));
  const labels = speakerLabels(meeting.body);
  const named = labels.filter(label => isPersonName(label) && !/\b(?:room|conference|studio|zoom)\b/i.test(label) &&
    !(ownerName && same(label,ownerName)) && !otherAlias.test(label));
  const namedWithOwner = named.length === 1 && labels.some(label => ownerAlias.test(label) || (!!ownerName && same(label,ownerName))) ? named[0] : undefined;
  const name = selectedName ?? namedWithOwner ?? (roster.length === 1 && isPersonName(roster[0]) ? roster[0] : undefined);
  if (!name || (roster.length && !roster.some(p => same(p,name)))) return null;
  if (namedWithOwner && !same(namedWithOwner,name)) return null;
  const frame = meetingFrame(name, "", text);
  // Preserve legacy processing for unlabelled and non-dialogue exports.
  return frame.labels.length === 2 && frame.turns ? frame : null;
}

export function needsSpeakerLabels(text: string, personLabel?: string, ownerName?: string) {
  if (hasMeetingIntroduction(text)) return false;
  const meeting = parseMeetingExport(text);
  const body = meeting?.body ?? text;
  const turns = readTurns(body);
  const labels = turns ? [...new Set(turns.map(t=>t.label))] : speakerLabels(body);
  const claims = /(?:^|[.!?]\s+|\n)\s*(?:I(?:\s|['’])|My\s)/im;
  if (!meeting && labels.length < 2) return false;
  if (!turns) return !!meeting && (claims.test(body) || /:\s*(?:I(?:\s|[\x27’])|My\s)/i.test(body));
  if (!turns.some(t=>t.paragraphs.some(p=>claims.test(p)))) return false;
  const me = labels.find(label=>ownerAlias.test(label) || (!!ownerName && same(label,ownerName)));
  const other = labels.find(label=>label!==me);
  if (labels.length!==2 || !me || !other || (meeting?.participants.length ?? 0)>2) return true;
  if (otherAlias.test(other) || (personLabel && (same(other,personLabel) || same(other,personLabel.split(" ")[0])))) return false;
  // The existing identity planner checks named speakers against roster and
  // selected identity. Rooms and diarization labels still require assignment.
  return !(!personLabel && isPersonName(other) && !/\b(?:room|studio|conference|zoom)\b/i.test(other));
}

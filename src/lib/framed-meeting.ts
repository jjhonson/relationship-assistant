import { meetingExportDay, parseMeetingExport, recentAssumedMeetingDay, speakerLabels } from "./meeting-export";

const fullName = /^[\p{Lu}][\p{L}\p{M}'’-]*(?: [\p{Lu}][\p{L}\p{M}'’-]*){1,4}$/u;
export function isPersonName(value: string) {
  return fullName.test(value) && !/\b(and|or|with|speaker|participant)\b/i.test(value);
}

/** Only an unquoted, leading owner introduction supplies the focal person. */
export function hasMeetingIntroduction(text: string) {
  return /^(?:here['’]s|here is|this is) my [^\n]{0,75}(?:conversation|meeting|call)(?: transcript)? with /i.test(text.trim());
}
export function framedMeeting(text: string) {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const match = /^(?:here['’]s|here is|this is) my (?:([a-z]+\.? \d{1,2}(?:st|nd|rd|th)?(?:,? \d{4})?|\d{4}-\d{2}-\d{2}) )?(?:conversation|meeting|call)(?: transcript)? with (.+?)[.:]?$/i.exec(header);
  if (!match || !isPersonName(match[2]) || !lines.some(line => line.trim())) return null;
  const document = lines.join("\n").trim();
  const exported = parseMeetingExport(document);
  const body = exported?.body ?? document;
  return { name: match[2], date: match[1] ?? "", body, document, headerDate: exported?.dateText ?? "",
    labels: speakerLabels(body), participants: exported?.participants ?? [] };
}

export function framedDay(frame: NonNullable<ReturnType<typeof framedMeeting>>, today: string) {
  const date = meetingExportDay(frame.date || frame.headerDate, today);
  const header = meetingExportDay(frame.headerDate, today);
  const conflict = frame.headerDate && frame.date && (!header || header.day !== date?.day);
  return { conflict: Boolean(conflict), suggested: date?.day ?? "", automatic: date && !conflict &&
    (!date.assumedYear || recentAssumedMeetingDay(date.day, today)) ? date.day : "" };
}

/** Normalize only two independently attributable turns. A room label or a
 * diarization number has no identity until the owner explicitly assigns it. */
export function attributedMeeting(frame: NonNullable<ReturnType<typeof framedMeeting>>, ownerLabel?: string) {
  const labels = frame.labels;
  if (labels.length !== 2 || frame.participants.length > 2) return null;
  const me = labels.find(label => /^(me|i)$/i.test(label));
  const contact = labels.find(label => label.toLowerCase() === frame.name.toLowerCase());
  const inferred = me && (contact || labels.some(label => /^them$/i.test(label))) ? me : undefined;
  const owner = ownerLabel ?? inferred;
  if (!owner || !labels.includes(owner) || (me && owner !== me) || owner === contact) return null;
  const rows = frame.body.split(/\r?\n/).filter(line => line.trim()).map(line => {
    const colon = line.indexOf(":");
    const label = line.slice(0, colon).trim();
    if (colon < 0 || !labels.includes(label)) return null;
    return (label === owner ? "Me" : "Them") + ": " + line.slice(colon + 1).trim();
  });
  return rows.every(row => row !== null) ? rows.join("\n") : null;
}

/** Legacy exports can arrive without an owner introduction. Keep their
 * existing extraction path for attributable material, but never let an
 * anonymous first-person claim become a personal fact based on page scope. */
export function needsSpeakerLabels(text:string, personLabel?:string) {
  if (framedMeeting(text)) return false;
  const meeting = parseMeetingExport(text);
  const body = meeting?.body ?? text;
  const labels = speakerLabels(body);
  if (!labels.length) return !!meeting && /(?:^|[.!?]\s+|\n)\s*(?:I(?:\s|['’])|My\s)/im.test(body);
  if (!meeting && labels.length < 2) return false;
  const owns = labels.find(label=>/^(?:Me|I)$/i.test(label));
  const contact = personLabel?.toLowerCase();
  for (const line of body.split(/\r?\n/)) {
    const turn = /^\s*([^:]+):\s*(?:I(?:\s|['’])|My\s)/i.exec(line);
    if (!turn) continue;
    const label = turn[1].trim();
    if (label === owns || !labels.includes(label)) continue;
    if (labels.length===2 && owns && (/^(?:Them|Other person|Other speaker)$/i.test(label) ||
        contact === label.toLowerCase())) continue;
    // A named two-party participant can still be resolved by the normal
    // identity planner on Home. Generic numbers and rooms cannot.
    if (!contact && owns && isPersonName(label) && !/\b(?:room|studio|conference|zoom)\b/i.test(label)) continue;
    return true;
  }
  return false;
}

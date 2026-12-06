import { uncertainOutcome } from "./conversation-plans";
import type { MemoryLine, PortraitGroup } from "./relationship-overview";

type Row = MemoryLine & {section:string; category:string};
const lower = (s:string) => s.trim().toLowerCase().replace(/\s+/g," ");
const genericInterest = /^(?:personal )?(?:interests?|hobb(?:y|ies)|activities|activity|pastime)$/i;
const familyRoles = /^(?:spouse|partner|child|children|sibling|parent|roommate|grandparent|grandchild)$/i;
const expertise = /\b(?:specialt(?:y|ies)|expertise|speciali[sz]ation|project experience|professional experience|profession|craft)\b/i;

export function extractionFragment(label:string, value:string, category:string) {
  if (/^(?:(?:employment |job |role )?(?:start|end) date|date|transcription(?: note)?|timestamp|meeting venue)$/i.test(label) ||
      /^(?:present|\d{4}(?:-\d\d){0,2})[.]?$/i.test(value)) return true;
  if (category !== "Work") return false;
  // A profile line starting with a date range or consisting only of a place
  // cannot identify the appointment to which it belongs.
  const date = "(?:(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\\.?\\s+)?(?:19|20)\\d{2}(?:-\\d\\d(?:-\\d\\d)?)?";
  if (new RegExp("^(?:from |since )?"+date+"(?:\\s*(?:[-–—·|,]|to\\b|until\\b|in\\b)|[.]?$)","i").test(value)) return true;
  return /^(?:experience|(?:employment|work|role|career)(?: history| detail| experience)?|profile (?:detail|fragment))$/i.test(label) &&
    (/^(?:based in|location[: ]|greater\b.+ area\b)/i.test(value) ||
     /^[\p{Lu}][\p{L} .'-]+,\s*(?:[A-Z]{2}|[\p{Lu}][\p{L} .'-]+)[.]?$/u.test(value));
}

const resolved = /\b(?:cancel(?:l)?ed|called off|completed|fulfilled|finished|received|returned from|got back from|went on)\b/i;
export function resolvedDevelopment(state:string) {
  return resolved.test(state) && !uncertainOutcome.test(state) && !/\b(?:plans?|before|after)\b/i.test(state);
}
function priority(row:Row) {
  if (/\b(?:caregiving|family care|recovery|diagnosis)\b/i.test(row.label) || familyRoles.test(row.label)) return 3;
  if (/\b(?:expertise|speciali[sz]ation)\b/i.test(row.label)) return 4;
  if (expertise.test(row.label)) return 3;
  if (/\b(?:usually|regularly|every|tradition|longtime|lifelong|favorite|favourite)\b/i.test(row.value)) return 2;
  if (row.contextSourceIds) return 0;
  return 1;
}

// Derive a subject from an explicit label or a short named interest. A shared
// word in two unrelated descriptions is insufficient to combine them.
function interestSubject(row:Row) {
  const label = lower(row.label);
  if (genericInterest.test(label)) {
    const value = row.value.replace(/^(?:enjoys? |likes? |loves? )?(?:playing |doing )?/i,"").replace(/[.!]$/,"");
    return /^[\p{L}][\p{L} -]{0,39}$/u.test(value) && value.split(/\s+/).length <= 4 ? lower(value) : "";
  }
  return label.replace(/^(?:favorite|favourite|preferred) /,"").replace(/ (?:interest|hobby|handicap|course|outing|equipment|practice|lesson|trip)s?$/,"");
}
function groupInterests(rows:Row[]):Row[] {
  const groups = new Map<string,Row[]>();
  for (const row of rows) {
    const subject = interestSubject(row) || row.id;
    const group = groups.get(subject) ?? [];
    group.push(row);
    groups.set(subject,group);
  }
  return [...groups.entries()].map(([subject,[first,...others]]) => {
    if (!others.length) return first;
    const name = subject[0].toUpperCase()+subject.slice(1);
    return {...first,label:name,related:others.slice(0,1)};
  });
}

export function selectPortrait(rows:Row[]):PortraitGroup[] {
  const order = ["Family & life","Shared history","Work & projects","Looking ahead",
    "Interests & activities","Earlier chapters","Places & plans"];
  const seen = new Set<string>();
  const groups = order.map(label => {
    const candidates = rows.filter(row => row.section === label && !extractionFragment(row.label,row.value,row.category))
      .sort((a,b) => priority(b)-priority(a) || b.date.localeCompare(a.date));
    const unique = candidates.filter(row => {
      const key = lower(row.value).replace(/[.!]$/,"") +
        (row.category==="Family" || row.category==="Location" || /location/i.test(row.label) ? ":"+lower(row.label) : "");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const items = label === "Interests & activities" ? groupInterests(unique) : unique;
    return {label,items:items.slice(0,3)};
  }).filter(group => group.items.length);
  const selected = new Set<string>();
  for (let level=0;level<3;level++) for (const group of groups) {
    const item = group.items[level];
    if (item && selected.size<8) selected.add(item.id);
  }
  return groups.map(group => ({...group,items:group.items.filter(row=>selected.has(row.id))})).filter(group=>group.items.length);
}

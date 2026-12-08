import { validPastDate } from "./connection-journey";

const dayMs = 86_400_000;
const calendarDay = (time: number) => new Date(time).toISOString().slice(0,10);

// An attributed first-person statement with a destination, rather than an
// intention such as "going to book tickets". Retain the interpreted plan only.
export function statedTrip(statement: string) {
  const match = /^(?:I['’]m|I am) (?:going|travelling|traveling|heading) to (the (?:coast|mountains|lake|beach|cabin)|[\p{Lu}][\p{L}’'-]*(?: [\p{Lu}][\p{L}’'-]*){0,2}) (next week|next month)[.!]?$/u.exec(statement.trim());
  if (match) return {topic:"Trip to "+match[1],state:"Plans to go to "+match[1]+" "+match[2]};
  const update = /^I (got back from|cancelled|canceled|postponed) my trip to (the (?:coast|mountains|lake|beach|cabin)|[\p{Lu}][\p{L}’'-]*(?: [\p{Lu}][\p{L}’'-]*){0,2})[.!]?$/u.exec(statement.trim());
  if (update) return {topic:"Trip to "+update[2],state:update[1][0].toUpperCase()+update[1].slice(1)+" the trip to "+update[2]};
}

// Speculation, negation and conditional clauses cannot establish an outcome.
export const uncertainOutcome = /\b(?:if|whether|maybe|may|might|would|could|possibly|probably|likely|apparently|reportedly|allegedly|supposedly|seem(?:s|ed)?|appear(?:s|ed)?|heard|said|told|rumou?red|once|when|unsure|unclear|not|never|(?:hasn|hadn|wasn|isn|didn|haven)['’]t|hoping|hopes?|waiting)\b/i;

function planWindow(state: string, observed: string) {
  // Mixed timing, a booking deadline or a reschedule needs more evidence.
  const dates = state.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  const relative = state.match(/\b(?:next|last|this) (?:week|month|year)\b/gi) ?? [];
  if (dates.length + relative.length !== 1 || /\b(?:book(?:ed|ing)?|reserv(?:e|ed|ation)|tickets?|before|after|maybe|might|if|instead|or|but|said|originally|was planning|had planned)\b/i.test(state)) return;
  const day = /\b(?:for|on|starting|departing) (\d{4}-\d{2}-\d{2})[.!]?$/i.exec(state)?.[1];
  if (day && validPastDate(day,day)) return {start:day,end:day};
  if (!validPastDate(observed,observed)) return;
  const anchor = new Date(observed+"T00:00:00Z");
  if (/\bnext week[.!]?$/i.test(state)) {
    // Following calendar week, Monday through Sunday. Never presume a departure day.
    const start = anchor.getTime() + (7 - ((anchor.getUTCDay()+6)%7))*dayMs;
    return {start:calendarDay(start),end:calendarDay(start+6*dayMs)};
  }
  if (/\bnext month[.!]?$/i.test(state)) {
    return {start:calendarDay(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+1,1)),
      end:calendarDay(Date.UTC(anchor.getUTCFullYear(),anchor.getUTCMonth()+2,0))};
  }
}

/** Relative wording in a dated saved interpretation describes the conversation
 * week, even if the reader opens the record months later. */
export function datedPlanWording(value:string) {
  const text = statedTrip(value)?.state ?? value;
  return text.replace(/^Plans to go to (.+) next (week|month)[.!]?$/i,
    (_,place:string,period:string) => "Planned to go to "+place+" the following "+period.toLowerCase());
}

export function planFollowUp(topic: string, state: string, observed: string, today: string) {
  const trip = statedTrip(state);
  const subject = (trip?.topic ?? topic).replace(/^Trip to /,"trip to ");
  const wording = trip?.state ?? state;
  const event = /\b(?:trip|visit|travel|race|conference|vacation|holiday|outing|journey)\b/i.test(subject+" "+wording);
  if (!event) return;
  if (uncertainOutcome.test(wording.replace(/^(?:did not go|didn['’]t go)\b/i,"")))
    return "How are things looking for the "+subject+"?";
  if (/\b(?:cancel(?:ed|led)|postponed|called off|reschedul(?:ed|ing)|no longer|decided against|changed plans|didn['’]t go|did not go)\b/i.test(wording))
    return "How are things looking after the change of plans?";
  if (/^(?:(?:I|they|he|she|we|the group)\s+)?(?:(?:have|has|had)\s+)?(?:returned from|got back from|went on|finished|completed|back from) (?:the |a |my |their |her |his )?(?:[\p{L}-]+ ){0,2}(?:trip|visit|race|conference|vacation|holiday|outing|journey)(?: to (?:[\p{L}-]+ ){0,2}[\p{L}-]+)?(?: (?:yesterday|last (?:week|month)))?[.!]?$/iu.test(wording.trim()) &&
      !/\b(?:book(?:ing|ed)?|reservation|planning|checklist|preparations?|registration)\b/i.test(wording) && !wording.includes("?")) return "What stood out about the "+subject+"?";
  if (/\b(?:returned from|got back from|completed|finished)\b/i.test(wording)) return "How are things looking for the "+subject+"?";
  if (!/\b(?:plans?|planning|planned|hopes?|scheduled|going|heading|travel(?:l)?ing)\b/i.test(wording)) return;
  const window = planWindow(wording,observed);
  if (window && window.end < today) return "Did the "+subject+" go ahead? How did it go?";
  if (window && today < window.start) return "How are plans for the "+subject+" coming along?";
  return "How are things looking for the "+subject+"?";
}

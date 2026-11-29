/** A cautious local hint; no relationship is created or automatically linked. */
export type HomePersonChoice = { id: string; label: string };

export function suggestHomePerson(text: string, people: HomePersonChoice[]) {
  const excerpt = text.slice(0, 1000);
  const names = people.filter((person) => person.id && person.label.trim());
  const escape = (value: string) => value.replace(/[.*+?^()|[\]\\$]/g, "\\$&");

  // Prefer full saved labels. A mention of two people is ambiguous.
  const exact = names.filter((person) =>
    new RegExp("(^|[^A-Za-z])" + escape(person.label.trim()) + "($|[^A-Za-z])", "im").test(excerpt));
  if (exact.length === 1) return { id: exact[0].id, ambiguous: false };
  if (exact.length > 1) return { id: null, ambiguous: true };

  // A first name only counts after an explicit cue or as a speaker,
  // and only when associated with exactly one saved person.
  const contextual = names.filter((person) => {
    const first = person.label.trim().split(/\s+/)[0];
    if (first.length < 2) return false;
    const cue = new RegExp(
      "(?:\\b(?:with|met|saw|about|called|spoke to|talked to)\\s+" + escape(first) + "\\b)|" +
      "(?:^\\s*" + escape(first) + "\\s*:)",
      "im",
    );
    return cue.test(excerpt);
  });
  return contextual.length === 1
    ? { id: contextual[0].id, ambiguous: false }
    : { id: null, ambiguous: contextual.length > 1 };
}


/** A named speaker paired with the owner's explicit Me/I label is stronger
 * evidence than an incidental mention. A new person is a suggestion only. */
export function transcriptParticipantHint(text: string, people: HomePersonChoice[]): {
  id: string | null; ambiguous: boolean; newPersonLabel?: string;
} | null {
  const speakers = [...text.matchAll(/^\s*([\p{L}][\p{L}\p{M} .'-]{0,79})\s*:\s*\S/gmu)]
    .map(match=>match[1].trim().replace(/\s+/g," "))
    .filter(label=>! /^(date|meeting date|call date|subject|from|to|cc|note|notes|meeting|summary|transcript|agenda)$/i.test(label));
  const owner = speakers.some(label => /^(me|i)$/i.test(label));
  if (!owner) return null;
  const other = new Map<string,string>();
  for (const label of speakers) if (!/^(me|i)$/i.test(label)) other.set(label.toLowerCase(),label);
  if (other.size > 1) return {id:null,ambiguous:true};
  const name = [...other.values()][0];
  if (!name) return null;
  const exact = people.filter(person=>person.label.trim().toLowerCase()===name.toLowerCase());
  if(exact.length>1)return {id:null,ambiguous:true};
  if(exact.length===1)return {id:exact[0].id,ambiguous:false};
  // Single names still use the existing unambiguous saved first-name hint.
  if(!name.includes(" "))return null;
  if(!/^\p{Lu}[\p{L}\p{M}'-]+(?: \p{Lu}[\p{L}\p{M}'-]+){1,4}$/u.test(name) ||
    /\b(?:speaker|participant|unknown|host|guest|interviewer|interviewee|meeting|assistant)\b/i.test(name)) return null;
  return {id:null,ambiguous:false,newPersonLabel:name};
}

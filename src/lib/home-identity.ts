import { parseMeetingExport, speakerLabels } from "./meeting-export";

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
  const meeting=parseMeetingExport(text);
  const speakers=speakerLabels(meeting?.body??text);
  const owner=speakers.some(label=>/^(me|i)$/i.test(label));
  const others=speakers.filter(label=>! /^(me|i)$/i.test(label));
  const known=(label:string)=>{
    const exact=people.filter(person=>person.label.trim().toLowerCase()===label.toLowerCase());
    if(exact.length||label.includes(" "))return exact;
    return people.filter(person=>person.label.trim().split(/\s+/)[0].toLowerCase()===label.toLowerCase());
  };
  // A roster can be incomplete (often it contains only the recorder).
  // It is not a source of new contacts or facts about the selected person.
  const roster=meeting?people.filter(person=>meeting.participants.some(part=>part.toLowerCase()===person.label.trim().toLowerCase())):[];
  if(roster.length>1||(meeting&&meeting.participants.length>2))return {id:null,ambiguous:true};
  if(!owner){
    if(!meeting)return null;
    const matches=people.filter(person=>speakers.some(label=>known(label).some(match=>match.id===person.id)));
    const named=speakers.filter(label=>! /^(?:speaker|participant)\s*\d+$|^(?:them|other person|other speaker)$/i.test(label));
    if(matches.length>1||named.length>2||(matches.length&&roster.length&&matches[0].id!==roster[0].id))return {id:null,ambiguous:true};
    if(named.length&&matches.length===0&&!roster.length)return {id:null,ambiguous:true};
    return {id:matches[0]?.id??roster[0]?.id??null,ambiguous:false};
  }
  if(others.length>1)return {id:null,ambiguous:true};
  const name=others[0];
  if(!name)return meeting?{id:roster[0]?.id??null,ambiguous:false}:null;
  if(/^(them|other person|other speaker)$/i.test(name))return {id:roster[0]?.id??null,ambiguous:false};
  const exact=known(name);
  if(exact.length>1)return {id:null,ambiguous:true};
  if(exact.length===1)return roster.length&&roster[0].id!==exact[0].id?{id:null,ambiguous:true}:{id:exact[0].id,ambiguous:false};
  if(!name.includes(" "))return meeting?{id:null,ambiguous:true}:null;
  if(roster.length)return {id:null,ambiguous:true};
  if(!/^\p{Lu}[\p{L}\p{M}'-]+(?: \p{Lu}[\p{L}\p{M}'-]+){1,4}$/u.test(name) ||
    /\b(?:speaker|participant|unknown|host|guest|interviewer|interviewee|meeting|assistant)\b/i.test(name)) return null;
  return {id:null,ambiguous:false,newPersonLabel:name};
}

/** Resolve only exact saved names or complete given-name tokens. Do not
 * guess which same-name person was intended from frequency or recency. */
export function namedPeople<T extends {personLabel:string}>(people:readonly T[], text:string) {
  const name = text.trim().toLowerCase();
  return people.filter(person => {
    const full = person.personLabel.trim().toLowerCase();
    return full === name || (!name.includes(" ") && full.split(/\s+/)[0] === name);
  });
}

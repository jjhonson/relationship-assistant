import type { HomeCaptureChoices, HomeCapturePlan } from "./home-direct-capture";
import { readMessageExchange, messageOwners, messageDialogue, messageSourceLabel } from "./message-exchange";
import { exactPreviouslyPastedConversation } from "./pasted-submission";
import type { RelationshipRecord } from "./relationship-record";

type Decision = Extract<HomeCapturePlan, {state:"clarify"}>
  | {state:"answer"; message:string; retainInput:true; evidence:never[]; offline:false}
  | {state:"ready"; person:RelationshipRecord; day:string; owner:string; dialogue:string; sourceLabel:string; localTime:[string,string] | null; labels:string[]};

export function planMessageExchange(text:string, people:readonly RelationshipRecord[], today:string,
  ownerName:string, contextId?:string, choices:HomeCaptureChoices = {}):Decision | null {
  const parsed = readMessageExchange(text);
  if (!parsed) return null;
  const answer = (message:string):Decision => ({state:"answer",message,retainInput:true,evidence:[],offline:false});
  const clarify = (field:Extract<HomeCapturePlan,{state:"clarify"}>["field"], question:string, extra:Partial<HomeCaptureChoices> = {}):Extract<HomeCapturePlan,{state:"clarify"}> =>
    ({state:"clarify",field,kind:"conversation",question,choices:{...choices,...extra,kind:"conversation",reviewedConversationSource:"messages"}});
  if ("issue" in parsed) return answer(parsed.issue);
  if (!parsed.channel) return clarify("channel","Where did you copy these messages from?");
  const selectedId = choices.relationshipId || contextId;
  const full = (name:string) => people.filter(p => p.personLabel.toLowerCase() === name.toLowerCase());
  const declared = parsed.name ? full(parsed.name) : [];
  const namedSpeakers = parsed.labels.filter(label => label.toLowerCase() !== ownerName.toLowerCase()).flatMap(full);
  const matches = parsed.name ? declared : namedSpeakers;
  const person = selectedId ? people.find(p => p.id === selectedId) : matches.length === 1 ? matches[0] : undefined;
  if (parsed.name && !declared.length || selectedId && !person ||
      person && (contextId && person.id !== contextId || parsed.name && !declared.includes(person) ||
        namedSpeakers.some(p => p.personLabel.toLowerCase() !== person.personLabel.toLowerCase())))
    return answer("The participants do not match the selected relationship. Check the name or choose the intended person’s record.");
  if (!person) return clarify("person","Which existing person exchanged these messages with you?");
  const options = messageOwners(parsed, person.personLabel, ownerName);
  if (!options.length) return answer("Check the speaker labels against this relationship. For a direct exchange, identify yourself and the correspondent in the draft.");
  const definite = options.find(label => /^(me|i)$/i.test(label) || label.toLowerCase() === ownerName.toLowerCase());
  const owner = choices.ownerSpeaker || definite;
  if (!owner) return {...clarify("speaker","Which label was yours? The other speaker will be attributed to "+person.personLabel+".",{relationshipId:person.id}),speakerOptions:options};
  if (!options.includes(owner)) return answer("The owner assignment conflicts with the speaker labels.");
  const day = choices.interactionDate || parsed.day;
  if (!day) return clarify("date",parsed.possibleDays.length ? "The numeric date has two readings. Which local day was this exchange?" : "On which local day did you exchange these messages?",{relationshipId:person.id,ownerSpeaker:owner});
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(day)) || !new Date(day).toISOString().startsWith(day) ||
      day > today || parsed.day && parsed.day !== day || parsed.possibleDays.length && !parsed.possibleDays.includes(day))
    return answer("Check the local date against the messages and select a single past day.");
  const sourceLabel = messageSourceLabel(parsed.channel);
  const exact = exactPreviouslyPastedConversation(person,{transcript:text,interactionDate:day,sourceLabel,ownerSpeaker:owner});
  const overlap = person.sources.filter(s => s.observedAt === day && (s.id.startsWith("pasted:") || s.granola || s.gmailImport || s.source === "transcript"));
  const overlapIds = JSON.stringify(overlap.map(s=>s.id).sort());
  if (!exact && overlap.length && choices.reviewedOverlap !== overlapIds)
    return clarify("overlap","There is already a source from "+day+" ("+overlap[0].label+"). Save this exchange separately?",{relationshipId:person.id,ownerSpeaker:owner,interactionDate:day,reviewedOverlap:overlapIds});
  return {state:"ready",person,day,owner,sourceLabel,localTime:parsed.localTime,labels:options,dialogue:messageDialogue(parsed,owner)};
}

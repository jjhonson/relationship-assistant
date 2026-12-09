import { attributedMeeting, framedDay, framedMeeting } from "./framed-meeting";
import type { CaptureInterpretation, CaptureKind, CaptureSource } from "./conversational-capture";
import { looksLikePastedConversation, introducedEmail } from "./conversational-capture";
import { parseMeetingExport, meetingHeaderDay, recentAssumedMeetingDay } from "./meeting-export";
import type { HomePersonChoice } from "./home-identity";
import { suggestHomePerson, transcriptParticipantHint } from "./home-identity";

type KnownKind = Exclude<CaptureKind, "uncertain">;
export type HomeCaptureChoices = {
  kind?: KnownKind;
  relationshipId?: string;
  newPersonLabel?: string;
  interactionDate?: string;
  ownerSpeaker?: string;
  reviewedOverlap?: string;
  reviewedConversationSource?: CaptureSource;
};
export type HomeCapturePlan =
  | { state: "clarify"; field: "kind" | "person" | "date" | "speaker" | "channel" | "overlap"; question: string;
      speakerOptions?: string[]; kind?: KnownKind; choices: HomeCaptureChoices }
  | { state: "ready"; kind: KnownKind; source: CaptureSource;
      relationshipId: string; interactionDate: string; choices: HomeCaptureChoices };

function validDay(value: string, today: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value > today) return false;
  const date = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

function precedingDay(today: string) {
  if (!validDay(today, today)) throw new Error("Local date unavailable.");
  const date = new Date(today + "T12:00:00.000Z");
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/**
 * Only a FIRST-PERSON report of a conversation/encounter can establish the
 * interaction date. "Judy might run tomorrow" never establishes a conversation
 * date, even though it contains a time expression.
 *
 * Deterministic local-day extraction prevents UTC midnight from moving a
 * Nov 25 Denver "yesterday" conversation to Nov 25 or Nov 26.
 */
export function reportedConversationDay(text: string, localToday: string): string {
  const sentence = text.split(/[.!?\n]/).find((line) =>
    /\b(?:I|we)\s+(?:spoke|talked|met|called|chatted|caught up|had (?:a|an) (?:call|conversation|meeting))\b/i.test(line));
  if (!sentence) return "";
  const encounter = /\b(?:I|we)\s+(?:spoke|talked|met|called|chatted|caught up|had (?:a|an) (?:call|conversation|meeting))\b/i.exec(sentence);
  if (!encounter) return "";
  const preceding = sentence.slice(0, encounter.index).trim().replace(/,$/, "").trim();
  // "Yesterday I met Judy" is an unambiguous first-person event date.
  if (/^(today|yesterday)$/i.test(preceding)) {
    return preceding.toLowerCase() === "today" ? localToday : precedingDay(localToday);
  }
  // "I spoke with Judy yesterday" is dated. "I spoke with Judy ABOUT
  // her race yesterday" is not: the date might refer to the race.
  const after = sentence.slice(encounter.index + encounter[0].length).split(/[,;:]/)[0];
  const rel = /\b(yesterday|today)\b/i.exec(after);
  if (!rel) return "";
  const between = after.slice(0, rel.index);
  if (between.trim().split(/\s+/).length > 9 ||
      /\b(?:about|because|since|who|which|that|she|he|they|when|while|before|after)\b/i.test(between)) {
    return "";
  }
  return rel[1].toLowerCase() === "today" ? localToday : precedingDay(localToday);
}

export function planHomeCapture(input: {
  text: string;
  frame?: ReturnType<typeof framedMeeting>;
  ownerName?: string;
  interpretation: CaptureInterpretation;
  people: HomePersonChoice[];
  today: string;
  choices?: HomeCaptureChoices;
  importedTextFile?: boolean;
  // Optional relationship-page context, not an instruction to merge identities.
  contextRelationshipId?: string;
}): HomeCapturePlan {
  const { text, interpretation, people, today } = input;
  const initialChoices = input.choices ?? {};
  const type = initialChoices.kind ?? interpretation.kind;

  // Even a mistaken model interpretation or an explicit choice cannot cause
  // recognizable pasted third-party dialogue to be retained as a user note.
  const pasted = looksLikePastedConversation(text);
  const kind = pasted ? "conversation" : type;
  const choices:HomeCaptureChoices=kind==="conversation"&&pasted
    ? {...initialChoices,kind:"conversation",reviewedConversationSource:interpretation.source}
    : initialChoices;
  if (input.importedTextFile && !choices.kind && kind !== "conversation") {
    return {
      state: "clarify", field: "kind",
      question: "Is this your own writing or copied conversation material?",
      choices,
    };
  }
  if (kind === "uncertain") return {
    state: "clarify", field: "kind",
    question: "Is this your own note, a private thought, or a pasted conversation?",
    choices,
  };
  // An explicit first-person memory conflicts with the model's "pasted
  // conversation" or "moment" category. Ask about authorship before choosing
  // whether to preserve the user's words or discard the pasted original.
  if (!pasted && !initialChoices.kind && kind !== "note" &&
      reportedConversationDay(text, today)) {
    return {
      state: "clarify", field: "kind",
      question: "Is this your own recollection or a pasted conversation?",
      choices,
    };
  }
  if (kind === "moment") return {
    state: "ready", kind, source: "unspecified",
    relationshipId: "", interactionDate: "", choices,
  };

  const frame = kind === "conversation" ? input.frame ?? framedMeeting(text) : null;
  const matches = frame ? people.filter(person => person.label.toLowerCase() === frame.name.toLowerCase()) : [];
  const scopedMatch = matches.find(person=>person.id===input.contextRelationshipId);
  const speaker = frame ? {id: scopedMatch?.id ?? (matches.length === 1 ? matches[0].id : null), ambiguous: !scopedMatch && matches.length > 1,
    newPersonLabel: matches.length ? undefined : frame.name} : kind === "conversation" ? transcriptParticipantHint(text, people) : null;
  const hint = speaker ?? suggestHomePerson(text, people);
  const contextId = input.contextRelationshipId ?? "";
  if (contextId && !people.some((person) => person.id === contextId)) {
    throw new Error("The open relationship is no longer available.");
  }
  // An explicit mention of another saved person or multiple possible
  // people overrides the implicit context and must be clarified.
  const conflictingPerson = Boolean(contextId && (hint.id && hint.id !== contextId ||
    speaker?.newPersonLabel));
  const needsChoice = (hint.ambiguous || conflictingPerson) && !choices.relationshipId;
  const selected = choices.relationshipId ?? hint.id ?? contextId;
  if (!selected || needsChoice) {
    return {
      state: "clarify", field: "person", kind,
      question: !contextId && !needsChoice && speaker?.newPersonLabel
        ? "Is this a conversation with " + speaker.newPersonLabel + "?"
        : needsChoice
        ? "Which person is this about?"
        : kind === "conversation"
          ? "Who was this conversation with?"
          : "Who is this note about?",
      choices: !contextId && !needsChoice && speaker?.newPersonLabel && !choices.relationshipId
        ? { ...choices, relationshipId: "__new__", newPersonLabel: speaker.newPersonLabel }
        : choices,
    };
  }
  if (selected !== "__new__" && !people.some((person) => person.id === selected)) {
    throw new Error("The selected relationship is no longer available.");
  }
  if (kind === "conversation" && selected === "__new__") {
    const name = choices.newPersonLabel?.trim() ?? "";
    if (!name || name.length > 120 || /[\x00-\x1f\x7f]/.test(name)) {
      return { state: "clarify", field: "person", kind,
        question: "What is the name of the person in this conversation?", choices };
    }
  }

  // A first-person statement inside an email is not the owner reporting an encounter.
  const meeting=kind==="conversation"?parseMeetingExport(text):null;
  const meetingInput=kind==="conversation"&&(!!meeting||interpretation.source==="meeting")&&!introducedEmail(text);
  const headerDay=meetingInput?meetingHeaderDay(text,today):null;
  const inferred=meetingInput?(headerDay?.assumedYear?headerDay.day:
    !headerDay?suggestedSameYearMeetingDay(text,interpretation.question,today):""):"";
  const automatic=inferred&&recentAssumedMeetingDay(inferred,today)?inferred:"";
  const textDay = introducedEmail(text) || pasted || meeting ? "" : reportedConversationDay(text, today);
  const frameDate = frame ? framedDay(frame, today) : null;
  const date = choices.interactionDate || (frameDate ? frameDate.automatic : (
    kind === "conversation"
      ? (headerDay&&!headerDay.assumedYear?headerDay.day:automatic||(!meeting&&!headerDay?interpretation.interactionDate||textDay:""))
      : textDay
  ));
  if (date && !validDay(date, today)) throw new Error("Enter a valid past conversation date.");
  if (kind === "conversation" && !date) {
    const assumed = frameDate?.suggested || inferred;
    return {
      state: "clarify", field: "date", kind,
      question: frameDate?.conflict ? "The introduction and meeting header give different dates. Which date should I use?" : assumed ? "Meeting date (assumed this year). Confirm or adjust." :
        (meeting ? "When did this meeting happen?" : interpretation.question || "When did this conversation happen?"),
      choices: assumed ? { ...choices, interactionDate: assumed } : choices,
    };
  }
  if (frame && !attributedMeeting(frame, choices.ownerSpeaker, input.ownerName)) return {
    state: "clarify", field: "speaker", kind, question: "Which speaker label was yours? The other speaker will be attributed to " + frame.name + ".",
    speakerOptions: frame.labels.filter(label => attributedMeeting(frame,label,input.ownerName)),
    choices: { ...choices, interactionDate: date, relationshipId: selected },
  };
  return {
    state: "ready", kind,
    source: kind === "conversation" ? meeting || frame ? "meeting" : interpretation.source : "unspecified",
    relationshipId: selected === "__new__" ? "" : selected,
    interactionDate: date,
    choices,
  };
}


/** Evidence-bound fallback for a date clarification when no explicit
 * meeting header was parsed. Never use a date from a spoken turn. */
export function suggestedSameYearMeetingDay(text: string, question: string, today: string) {
  if (!validDay(today, today)) return "";
  const match = /^What year was (?:this|the) ([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)? (?:meeting|call|conversation)\?$/i.exec(question.trim())??
    /^What year did (?:this|the) ([A-Za-z]+)\s+(\d{1,2})(?:st|nd|rd|th)? (?:meeting|call|conversation) (?:take place|happen|occur)\?$/i.exec(question.trim());
  if (!match) return "";
  const months = ["january","february","march","april","may","june","july","august","september","october","november","december"];
  const monthName = match[1].toLowerCase();
  const month = months.findIndex(name => name === monthName || name.slice(0,3) === monthName);
  if (month < 0) return "";
  const header = text.slice(0, 800).split(/^\s*[\p{L}][\p{L}\p{M} .'-]{0,80}:\s*(?!\d)\S/mu)[0];
  // A dedicated Date: line is also valid; include it when it precedes dialogue.
  const dateLine = text.slice(0, 800).split(/\r?\n/).find(line => /^\s*(?:date|meeting date|call date)\s*:/i.test(line)) ?? "";
  const evidence = header + "\n" + dateLine;
  const monthPattern = months[month].slice(0,3) + "(?:" + months[month].slice(3) + ")?";
  const occurrence = new RegExp("\\b"+monthPattern+"\\.?\\s+0?"+Number(match[2])+"(?:st|nd|rd|th)?\\b","i");
  if (!occurrence.test(evidence) || /\b(?:19|20)\d{2}\b|\b(?:last year|previous year|years ago)\b/i.test(evidence)) return "";
  const day = today.slice(0,4)+"-"+String(month+1).padStart(2,"0")+"-"+String(Number(match[2])).padStart(2,"0");
  return validDay(day,today) ? day : "";
}

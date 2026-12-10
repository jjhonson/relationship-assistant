"use server";

import { createHash } from "node:crypto";
import { requirePrivateAlphaRuntime } from "@/lib/private-alpha-runtime";

import { revalidatePath } from "next/cache";
import { interpretConversationalCapture, introducedEmail, looksLikePastedConversation, type CaptureKind, type CaptureSource } from "@/lib/conversational-capture";
import { suggestHomePerson, transcriptParticipantHint } from "@/lib/home-identity";
import type { RelationshipRecord } from "@/lib/relationship-record";
import { conversationTakeaways } from "@/lib/conversation-takeaways";
import type { DialogueContext } from "@/lib/dialogue-intents";
import { canReviewGmail, handleDialogueTurn } from "@/lib/dialogue-turn";
import { attributedMeeting, conflictingParticipant, hasAssignableExport, exportAssignment, framedMeeting, hasMeetingIntroduction, needsSpeakerLabels } from "@/lib/framed-meeting";
import { planMessageExchange } from "@/lib/message-exchange-plan";
import { priorPastedReceipt, pastedCaptureDestination } from "@/lib/pasted-submission";
import { parseContactAssertions, priorContactAssertionReceipt, contactAssertionDestination, ContactAssertionEmailConflictError } from "@/lib/contact-assertions";
import { localContactProposal, mayProposeContactEdit } from "@/lib/contact-edit-review";
import { parseMeetingExport, hasMultipleMeetingTranscriptSections } from "@/lib/meeting-export";
import { answerNetworkQuestion } from "@/lib/network-lookup";
import { CapturePipelineError, captureFailureMessage, captureModelFailure, type CaptureFailureStage } from "@/lib/capture-failure";
import { planHomeCapture, type HomeCaptureChoices } from "@/lib/home-direct-capture";
import { readHomeSubmission, getCapture, getRelationship, listRelationships, listCapturesForRelationship, savePersonalMoment, saveContactAssertion } from "@/lib/relationship-store";
import { localCaptureEvidence } from "@/lib/capture-calendar";
import { savedCaptureDestination } from "@/lib/capture-return";
import { saveReviewedPersonCapture } from "@/app/relationships/conversational-actions";
import { learnFromNewPastedConversation } from "@/app/relationships/actions";
import { saveQuickCaptureWithoutRedirect, saveUniversalCaptureWithoutRedirect } from "@/app/relationships/capture-actions";
import { interpretRelationshipEntry, scopedInputGuard } from "@/lib/relationship-entry";

function contactReceiptReply(personId:string, requestId:string): {state:"saved";destination:string;message:string;dialogue?:DialogueContext} {
  return {state:"saved" as const, destination:contactAssertionDestination(personId,requestId),
    message:"Contact details updated."};
}

function pastedReceiptReply(people: Array<{id:string;personLabel:string}>, receipt:{relationshipId:string;sourceId:string}) {
  const person = people.find(item=>item.id===receipt.relationshipId)!;
  return {state:"saved" as const,destination:pastedCaptureDestination(person.id,receipt.sourceId),
    dialogue:{personId:person.id,personLabel:person.personLabel},message:"This conversation was already saved."};
}

function copiedMessageReceipt(destination:string, updated:RelationshipRecord | null, before:RelationshipRecord,
  sourceLabel:string, day:string) {
  const sourceId = new URL(destination,"http://localhost").searchParams.get("meetingSaved");
  const source = updated?.sources.find(s => s.id === sourceId);
  const rows = source && updated ? conversationTakeaways(updated,source,before) : [];
  return {state:"saved" as const,destination,
    dialogue:{personId:before.id,personLabel:before.personLabel},
    message:"Saved "+sourceLabel.replace("Manually pasted ","")+" with "+before.personLabel+" · "+day+
      (rows.length ? "\n"+rows.map(row=>"• "+row.label+" · "+row.value).join("\n") : ". No new takeaway to highlight.")};
}

function localToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: process.env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

/** Explicit user-requested interpretation. No database mutation or automatic AI scan on load. */
export async function previewHomeInput(text: string) {
  requirePrivateAlphaRuntime();
  if (typeof text !== "string" || !text.trim() || text.trim().length > 80_000) {
    throw new Error("Enter up to 80,000 characters to review.");
  }
  const people = await listRelationships();
  const personHint = suggestHomePerson(
    text, people.map((person) => ({ id: person.id, label: person.personLabel })),
  );
  // Deliberately do not send the entire private address book to the model.
  const interpretation = await interpretConversationalCapture({
    text, personLabel: "No existing person selected", currentDate: localToday(),
  }, {
    apiKey: process.env.OPENAI_API_KEY ?? "",
    model: process.env.OPENAI_RELATIONSHIP_MODEL,
  });
  return { interpretation, suggestedRelationshipId: personHint.id, ambiguousPerson: personHint.ambiguous };
}

export type ReviewedHomeInput = {
  text: string;
  kind: Exclude<CaptureKind, "uncertain">;
  source: CaptureSource;
  interactionDate: string;
  relationshipId: string;
  newPersonLabel?: string;
  submissionId?: string;
  submissionDigest?: string;
  matchedFrameId?: string;
  fromRelationshipRecord?: boolean;
  reviewedOverlap?: string;
  ownerSpeaker?: string;
};

/** A confirmed input uses one existing retention path, never an automatic relationship merge. */
export async function saveHomeInput(input: ReviewedHomeInput) {
  requirePrivateAlphaRuntime();
  if (!input || typeof input.text !== "string" || !input.text.trim() ||
      input.text.trim().length > 80_000) {
    throw new Error("Please enter text to save.");
  }
  if (!["conversation", "note", "moment"].includes(input.kind)) {
    throw new Error("Choose what kind of material to save.");
  }
  if (input.kind !== "conversation" && looksLikePastedConversation(input.text)) {
    throw new Error("This looks like a pasted conversation. Review it as a conversation so the full transcript is not retained.");
  }

  if (input.kind === "moment") {
    if (input.text.trim().length > 3_000) throw new Error("A moment can contain up to 3,000 characters.");
    const saved = await savePersonalMoment({
      description: input.text, consideration: "private", requestId: input.submissionId,
      ...(input.submissionDigest ? { submissionDigest: input.submissionDigest } : {}),
    });
    revalidatePath("/");
    revalidatePath("/moments");
    return { saved: true as const, destination: "/moments?saved=" + encodeURIComponent(saved.id), relatedMoment:saved.relatedMoment };
  }
  if (input.kind === "conversation") {
    if (!input.relationshipId && !input.newPersonLabel?.trim()) throw new Error("Choose or name the person in this conversation.");
    if (!input.interactionDate || input.interactionDate > localToday()) {
      throw new Error("Provide the actual conversation date before saving.");
    }
  }
  if (input.kind === "conversation" && !input.relationshipId && input.newPersonLabel) {
    const form = new FormData();
    form.set("source", input.source);
    form.set("interactionDate", input.interactionDate);
    form.set("transcript", input.text);
    if (input.ownerSpeaker) form.set("ownerSpeaker",input.ownerSpeaker);
    if (input.submissionId) form.set("submissionId", input.submissionId);
    const saved = await learnFromNewPastedConversation(input.newPersonLabel, form);
    revalidatePath("/");
    return { saved: true as const, destination:pastedCaptureDestination(saved.relationshipId,saved.sourceId) };
  }
  if (input.kind === "note" && !input.relationshipId) {
    // Only user-authored notes use the older global person-discovery path.
    // This may suggest a new identity, subject to the existing review rules.
    if (input.text.trim().length > 5_000) throw new Error("A note can contain up to 5,000 characters.");
    const form = new FormData();
    form.set("note", input.text);
    if (input.submissionDigest) form.set("submissionDigest", input.submissionDigest);
    if (input.submissionId) form.set("submissionId", input.submissionId);
    if (input.interactionDate) form.set("reportedInteractionAt", input.interactionDate);
    const { captureId } = await saveQuickCaptureWithoutRedirect(null, form);
    revalidatePath("/");
    return { saved: true as const, destination: "/captures/" + encodeURIComponent(captureId) };
  }
  if (!input.relationshipId) throw new Error("Choose an existing relationship.");
  const result = await saveReviewedPersonCapture(input.relationshipId, {
    text: input.text,
    kind: input.kind,
    source: input.source,
    interactionDate: input.interactionDate,
    submissionId: input.submissionId,
    ...(input.submissionDigest ? { submissionDigest: input.submissionDigest } : {}),
    ...(input.matchedFrameId ? {matchedFrameId:input.matchedFrameId} : {}),
    reviewedOverlap: input.reviewedOverlap,
    ...(input.ownerSpeaker ? {ownerSpeaker:input.ownerSpeaker} : {}),
    ...(input.fromRelationshipRecord === true ? { returnToRelationship: true } : {}),
  });
  revalidatePath("/");
  return result;
}

/** Same one-input Home, existing photo pipeline; nothing is stored until the user clicks Save. */
export async function saveHomePhotoInput(formData: FormData, contextRelationshipId?: string) {
  requirePrivateAlphaRuntime();
  if (contextRelationshipId) {
    const person = await getRelationship(contextRelationshipId);
    const expectedLabel = formData.get("expectedPersonLabel");
    if (!person || (expectedLabel && expectedLabel !== person.personLabel)) throw new Error("The selected relationship changed.");
  }
  if (typeof formData.get("note") === "string" && scopedInputGuard(String(formData.get("note"))) !== "none") {
    throw new Error("Questions or corrections with photo attachments are not supported. Nothing was saved.");
  }
  const file = formData.get("photo");
  if (!(file instanceof File) || file.size === 0) {
    throw new Error("Choose a photo to save.");
  }
  const result = await saveUniversalCaptureWithoutRedirect(contextRelationshipId ?? null, formData);
  if (result.error || !result.captureId) {
    throw new Error(result.error ?? "Photo save could not be confirmed.");
  }
  revalidatePath("/");
  return { destination: await savedCaptureDestination(result.captureId, contextRelationshipId, getCapture), ...(result.replayed ? {replayed:true} : {}) };
}

/**
 * One explicit Save request. Model classification is interpretation only;
 * writes use the same established, source-aware retention paths. On uncertainty
 * we return one narrow question and do not mutate any store.
 */
export async function submitHomeText(input: {
  text: string;
  submissionId: string;
  choices?: HomeCaptureChoices;
  dialogue?: DialogueContext;
  moments?: boolean;
  momentUrl?: string;
  considerMoment?: boolean;
  useRoleForHome?: boolean;
  importedTextFile?: boolean;
  pasted?: boolean;
  contextRelationshipId?: string;
}) {
  requirePrivateAlphaRuntime();
  if (!input || typeof input.text !== "string" || !input.text.trim() ||
      input.text.trim().length > 80_000 ||
      typeof input.submissionId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(input.submissionId)) {
    throw new Error("Invalid private save request.");
  }
  if (/^import (?:a |my )?granola (?:conversation|meeting)[.!]?$/i.test(input.text.trim()))
    return {state:"answer" as const,message:"Open Import a Granola conversation on Home.",offline:true,evidence:[],retainInput:true};
  let receiptInput = input;
  let stage: CaptureFailureStage = "read";
  try {
  const today = localToday();
  if (/^\s*(?:>|["“])/.test(input.text)) return {state:"answer" as const,message:"Is this a conversation you want to save? Introduce the person and date in your own words.",offline:false,evidence:[],retainInput:true};
  const {people: known, capture: priorCapture, moment: priorMoment} = await readHomeSubmission(input.submissionId);
  // Bind an authored receipt to the original form, before any model routing.
  const choices = input.choices ?? {};
  const submissionDigest = createHash("sha256").update(JSON.stringify([
    input.text.trim(), input.contextRelationshipId, choices.relationshipId, choices.newPersonLabel,
    choices.kind, choices.interactionDate, choices.ownerSpeaker, choices.reviewedConversationSource,
    !!input.moments, input.momentUrl ?? "", !!input.considerMoment, !!input.importedTextFile, !!input.useRoleForHome,
  ])).digest("hex");
  const prior = priorCapture ?? priorMoment;
  if (prior?.submissionDigest || priorCapture) {
    let matches = prior?.submissionDigest === submissionDigest;
    if (priorCapture && !priorCapture.submissionDigest) {
      // Earlier v1 captures stored the authored material, resolved person and
      // reported day. Look up that receipt without classifying the input again.
      const selected = choices.relationshipId ?? input.contextRelationshipId ??
        suggestHomePerson(input.text, known.map(p => ({id:p.id, label:p.personLabel}))).id;
      matches = priorCapture.source === "user-text" && priorCapture.note === input.text.trim() &&
        !input.moments && !input.importedTextFile && (!choices.kind || choices.kind === "note") &&
        (!input.contextRelationshipId || input.contextRelationshipId === priorCapture.contextRelationshipId) &&
        (selected === "__new__" ? null : selected) === priorCapture.contextRelationshipId &&
        (!choices.interactionDate || choices.interactionDate === priorCapture.reportedInteractionAt);
    }
    if (!matches) return {state:"failed" as const, stage:"validate" as const,
      message:"This submission belongs to different saved material. Review the record."};
    const destination = priorCapture ? await savedCaptureDestination(priorCapture.id, input.contextRelationshipId, getCapture)
      : "/moments?saved=" + encodeURIComponent(prior!.id);
    return {state:"saved" as const, destination, message:"This submission was already saved."};
  }
  if(input.contextRelationshipId && !known.some(person=>person.id===input.contextRelationshipId))
    throw new Error("The open relationship is no longer available.");
  const turn = await handleDialogueTurn(input,known,today, () => { stage = "save"; });
  if (turn) {
    if (turn.state === "saved") { revalidatePath("/","layout"); }
    return turn;
  }
  if (input.moments && !framedMeeting(input.text)) return {state:"answer" as const, message:"For copied material, introduce a dated conversation and identify the speakers. To save a private moment, enter your own account.",offline:false,evidence:[],retainInput:true};
  const corrected=priorContactAssertionReceipt(known,input);
  if(corrected.kind==="saved")return contactReceiptReply(corrected.relationshipId,input.submissionId);
  if(corrected.kind==="conflict")return {state:"failed" as const,stage:"validate" as const,message:"This save attempt belongs to different saved material."};
  const ownerName = process.env.RELATIONSHIP_USER_LABEL ?? "Jason";
  const message = planMessageExchange(input.text, known, today, ownerName, input.contextRelationshipId, choices);
  if (message && message.state !== "ready") return message;
  receiptInput = message ? {...input,choices:{...choices,ownerSpeaker:message.owner,relationshipId:message.person.id,interactionDate:message.day}} : input;
  const receipt=priorPastedReceipt(known,receiptInput);
  if(receipt.kind==="saved")return pastedReceiptReply(known,receipt);
  if(receipt.kind==="conflict")return {state:"failed" as const,stage:"validate" as const,
    message:"This save attempt is already associated with different saved material. Check the relationship before starting a new entry."};
  if (message) {
    stage = "save";
    const saved = await saveHomeInput({text:input.text,kind:"conversation",source:"messages",
      relationshipId:message.person.id,ownerSpeaker:message.owner,interactionDate:message.day,
      reviewedOverlap:choices.reviewedOverlap,submissionId:input.submissionId});
    const updated = await getRelationship(message.person.id);
    return copiedMessageReceipt(saved.destination, updated, message.person, message.sourceLabel, message.day);
  }
  if(!input.contextRelationshipId&&!input.importedTextFile&&!looksLikePastedConversation(input.text)){
    const networkAnswer=answerNetworkQuestion(input.text,known,today);
    if(networkAnswer)return networkAnswer;
  }
  if (!input.contextRelationshipId && !introducedEmail(input.text) && !parseMeetingExport(input.text) && !hasMeetingIntroduction(input.text) &&
      scopedInputGuard(input.text) !== "none") return {state:"answer" as const,message:"Use a person’s record for a question, or ask me to prepare for a conversation with their full name.",offline:false,evidence:[],retainInput:true};
  stage="validate";
  const pageContext = known.find(person => person.id === input.contextRelationshipId);
  const chosenLabel = known.find(person => person.id === input.choices?.relationshipId)?.personLabel
    ?? input.choices?.newPersonLabel;
  const offlinePreview = !process.env.OPENAI_API_KEY && process.env.NODE_ENV === "development" &&
    process.env.RA_DATASET_MODE === "fictional" && process.env.RA_STORAGE_BACKEND === "json";
  const frame = framedMeeting(input.text) ?? exportAssignment(input.text, pageContext?.personLabel ?? chosenLabel, ownerName, offlinePreview);
  if (hasMultipleMeetingTranscriptSections(frame?.document ?? input.text)) return {
    state:"answer" as const,message:"There is more than one transcript. Select one meeting to save.",evidence:[],offline:false,retainInput:true,
  };
  if (!frame && hasMeetingIntroduction(input.text) && input.text.includes("\n")) return {
    state:"answer" as const,message:"Please name one focal person in the introduction and identify the two speakers.",evidence:[],offline:false,retainInput:true,
  };
  if (frame && conflictingParticipant(frame,known,ownerName)) return {
    state:"answer" as const,message:"The meeting roster names a different saved participant. Check the selected meeting.",evidence:[],offline:false,retainInput:true,
  };
  if (frame && (frame.labels.length !== 2 || frame.participants.length > 2 || !frame.turns)) return {
    state:"answer" as const, message:"I couldn’t identify two complete speaker turns. Check the first speaker label and any additional speakers.", evidence:[], offline:false, retainInput:true,
  };
  if (frame && !frame.labels.some(label => attributedMeeting(frame,label,ownerName))) return {
    state:"answer" as const,message:"The speaker labels conflict with the named participants. Check the labels in this copy.",
    evidence:[],offline:false,retainInput:true,
  };
  if (!frame && offlinePreview && hasAssignableExport(input.text) && !pageContext && !chosenLabel && !input.choices?.relationshipId) {
    return {state:"clarify" as const,field:"person" as const,kind:"conversation" as const,question:"Who was this meeting with?",choices:{kind:"conversation" as const}};
  }
  if (!frame && !introducedEmail(input.text) && looksLikePastedConversation(input.text) &&
      needsSpeakerLabels(input.text,pageContext?.personLabel,ownerName)) {
    if (!pageContext && !chosenLabel && parseMeetingExport(input.text) && !input.choices?.relationshipId) return {
      state:"clarify" as const,field:"person" as const,kind:"conversation" as const,question:"Who was this meeting with?",choices:{kind:"conversation" as const},
    };
    return {state:"answer" as const,message:"I couldn’t identify which statements belong to whom. Check the participant names and speaker boundaries.",evidence:[],offline:false,retainInput:true};
  }
  const chosenId = input.choices?.relationshipId;
  const chosenPerson = chosenId && chosenId !== "__new__"
    ? known.find((person) => person.id === chosenId) : undefined;
  if (chosenId && chosenId !== "__new__" && !chosenPerson) {
    throw new Error("The selected relationship is no longer available.");
  }
  // The page context (or an explicit corrected selection) may help interpret
  // pronouns. Send one label only, never the full private contact list.
  const options = { apiKey: process.env.OPENAI_API_KEY ?? "", model: process.env.OPENAI_RELATIONSHIP_MODEL };
  // Person-page input must pass the intent gate before capture planning,
  // including retries after a previous capture clarification.
  let interpretation;
  const introduced=introducedEmail(input.text);
  const people=known.map(person=>({id:person.id,label:person.personLabel}));
  const speaker=looksLikePastedConversation(input.text)&&!introduced?transcriptParticipantHint(input.text,people):null;
  const reviewedSource=input.choices?.reviewedConversationSource;
  const reviewedConversation=input.choices?.kind==="conversation"&&
    !!reviewedSource&&["meeting","email","messages","notes","unspecified"].includes(reviewedSource)&&
    looksLikePastedConversation(input.text)&&scopedInputGuard(input.text)==="none";
  stage="interpret";
  if (frame) {
    const exact = people.filter(person => person.label.toLowerCase() === frame.name.toLowerCase());
    if ((chosenId==="__new__" && input.choices?.newPersonLabel?.trim().toLowerCase() !== frame.name.toLowerCase()) ||
        (pageContext && !exact.some(person => person.id === pageContext.id)) ||
        (pageContext && chosenId && chosenId !== pageContext.id) ||
        (chosenId && exact.length && !exact.some(person => person.id === chosenId))) {
      return {state:"answer" as const,message:"The named participant conflicts with the selected record. Check the introduction or open the correct person.",evidence:[],offline:false,retainInput:true};
    }
    interpretation = {kind:"conversation" as const,source:"meeting" as const,interactionDate:"",dateEvidence:"unknown" as const,summary:"Introduced conversation",question:""};
  } else if (pageContext) {
    const sender=introduced?.counterparty.toLowerCase().trim();
    const exact=sender?known.filter(person=>person.personLabel.trim().toLowerCase()===sender):[];
    const matches=sender?(exact.length?exact:sender.includes(" ")?[]:known.filter(person=>person.personLabel.trim().toLowerCase().split(/\s+/)[0]===sender)):[];
    // A fully validated direct batch is not dialogue simply because
    // several lines contain colon labels. A meeting/email/file never grants
    // field-confirmation authority, and named subjects must match the record.
    const correction=!input.importedTextFile&&!introduced&&!parseMeetingExport(input.text)&&
      !reviewedConversation&&!input.choices?.kind
      ?parseContactAssertions(input.text,pageContext.personLabel):{kind:"none" as const};
    const target = correction.kind==="assertions"
      ? {id:pageContext.id,ambiguous:false}
      : introduced
      ? {id:matches.length===1?matches[0].id:null,ambiguous:matches.length!==1}
      : speaker ?? suggestHomePerson(input.text, people);
    if (target.ambiguous || (correction.kind!=="assertions"&&speaker?.newPersonLabel) || (target.id && target.id !== pageContext.id) ||
        (chosenId && chosenId !== pageContext.id)) {
      const apparent=target.id&&target.id!==pageContext.id
        ? known.find(person=>person.id===target.id)?.personLabel
        : speaker?.newPersonLabel??(chosenId&&chosenId!==pageContext.id?chosenPerson?.personLabel:undefined);
      const message=apparent
        ? "This record is for "+pageContext.personLabel+", but the pasted material appears to concern "+apparent+". Nothing was saved."
        : "You're on "+pageContext.personLabel+"'s relationship. I couldn't confidently resolve the "+(introduced?"email correspondent":"people in the pasted material")+". Nothing was saved; your draft is still here.";
      return { state:"answer" as const, message, evidence:[], offline:false, retainInput:true };
    }
    // Exact direct statements remain a zero-model fast path. Otherwise use
    // the existing semantic interpretation call for a proposed update, with
    // no write until the user explicitly accepts the actual field values.
    const guard=scopedInputGuard(input.text);
    const allowContactReview=!input.importedTextFile&&!introduced&&!parseMeetingExport(input.text)&&
      !reviewedConversation&&!input.choices?.kind&&
      guard!=="question"&&guard!=="uncertain"&&!looksLikePastedConversation(input.text)&&
      mayProposeContactEdit(input.text);
    const localReview = allowContactReview && !options.apiKey && correction.kind==="none" ? localContactProposal(input.text,pageContext.personLabel) : null;
    if (localReview) return localReview;
    if(correction.kind==="invalid"&&(!allowContactReview || !options.apiKey))
      return {state:"answer" as const,message:"I couldn't safely identify all the contact changes. Nothing was changed; your input is still here.",evidence:[],offline:false,retainInput:true};
    if(correction.kind==="assertions"){
        stage="save";
        await saveContactAssertion(pageContext.id,input.text,input.submissionId,pageContext.personLabel);
        stage="confirm";
        revalidatePath("/relationships/"+encodeURIComponent(pageContext.id));
        revalidatePath("/relationships");
        revalidatePath("/");
        return contactReceiptReply(pageContext.id,input.submissionId);
    }
    if(reviewedConversation&&!introduced){
      // A recognizable transcript's previously selected retention/source path
      // does not need another paid classification just to accept its date.
      interpretation={kind:"conversation" as const,source:reviewedSource,interactionDate:"",
        dateEvidence:"unknown" as const,summary:"Pasted conversation",question:""};
    }else{
    const result = await interpretRelationshipEntry({
      text:input.text,record:localCaptureEvidence(pageContext,await listCapturesForRelationship(pageContext.id)),today,
      allowContactReview,contactReviewOnly:correction.kind==="invalid",
      offlinePreview: !options.apiKey && process.env.NODE_ENV === "development" &&
        (!process.env.RA_DATASET_MODE || process.env.RA_DATASET_MODE === "fictional") &&
        (!process.env.RA_STORAGE_BACKEND || process.env.RA_STORAGE_BACKEND === "json"),
    },options);
    if (result.state === "answer"||result.state==="contact-review") return result;
    interpretation = result.interpretation;
    }
  } else if(reviewedConversation&&!introduced){
    interpretation={kind:"conversation" as const,source:reviewedSource,interactionDate:"",
      dateEvidence:"unknown" as const,summary:"Pasted conversation",question:""};
  } else {
    interpretation = await interpretConversationalCapture({
      text: input.text, personLabel: chosenPerson?.personLabel ?? "No existing person selected",
      currentDate: today,
    }, options);
  }
  stage="validate";
  const plan = planHomeCapture({
    text: input.text,
    frame, ownerName,
    interpretation,
    people: known.map((person) => ({ id: person.id, label: person.personLabel })),
    today,
    choices: introduced&&pageContext ? {...input.choices,relationshipId:pageContext.id} : input.choices,
    importedTextFile: input.importedTextFile === true,
    contextRelationshipId: input.contextRelationshipId,
  });
  if (plan.state === "clarify") return plan;
  if (pageContext && plan.kind === "moment") {
    return {state:"answer" as const,message:"Use Home to save a personal moment. Nothing was changed.",evidence:[],offline:false,retainInput:true};
  }
  if (pageContext && plan.relationshipId !== pageContext.id) {
    return {state:"answer" as const,message:"You're on "+pageContext.personLabel+"'s relationship, but the capture could not be assigned to that record confidently. Nothing was saved; your draft is still here.",evidence:[],offline:false,retainInput:true};
  }
  stage="save";
  const saved = await saveHomeInput({
    text: input.text,
    kind: plan.kind,
    ...(plan.kind !== "conversation" ? { submissionDigest } : {}),
    source: plan.source,
    relationshipId: plan.relationshipId,
    newPersonLabel: plan.kind === "conversation" && !plan.relationshipId ? plan.choices.newPersonLabel : undefined,
    interactionDate: plan.interactionDate,
    submissionId: input.submissionId,
    fromRelationshipRecord: !!pageContext,
    ownerSpeaker: plan.choices.ownerSpeaker,
    matchedFrameId: frame && !pageContext && chosenPerson ? chosenPerson.id : undefined,
  });
  const destinationPerson = /^\/relationships\/([^/?#]+)/.exec(saved.destination)?.[1];
  const captureId = /^\/captures\/([^/?#]+)/.exec(saved.destination)?.[1];
  const capture = captureId && plan.relationshipId ? await getCapture(decodeURIComponent(captureId)) : null;
  const linkedId = capture?.contextRelationshipId === plan.relationshipId && capture?.people.some(p=>p.resolution==="linked" && p.relationshipId===plan.relationshipId)
    ? plan.relationshipId : null;
  const savedPerson = destinationPerson ? await getRelationship(decodeURIComponent(destinationPerson)) : linkedId ? await getRelationship(linkedId) : undefined;
  const source = savedPerson?.sources.find(s=>s.id==="pasted:"+input.submissionId);
  const askOrigin = !!source && savedPerson?.sources.filter(s=>s.id.startsWith("pasted:")).length === 1 && !savedPerson.durableFacts.some(f=>/shared history|how we met/i.test(f.label));
  const offerGmail = !!source && !!savedPerson && !askOrigin && canReviewGmail(savedPerson.id);
  const takeaways = savedPerson && source ? conversationTakeaways(savedPerson,source,known.find(p => p.id === savedPerson.id)) : [];
  const receiptText = takeaways.length ? "Here’s what I’m taking away from this" + "\n" +
    takeaways.map(row => "• " + row.label + " · " + row.value).join("\n") :
    source ? (source.speakerAttribution ? "Conversation saved. Speaker attribution is uncertain." :
      "Conversation saved. I have no distinct new takeaway to highlight.") : "Saved.";
  return { state: "saved" as const, destination: saved.destination,
    ...("relatedMoment" in saved ? {relatedMoment:saved.relatedMoment} : {}),
    ...(savedPerson ? {dialogue:{personId:savedPerson.id,personLabel:savedPerson.personLabel,...(askOrigin ? {introductionSource:source.id} : {}),...(offerGmail ? {offeredGmail:true} : {})}} : {}),
    message:receiptText+(askOrigin ? " How did you meet?" : offerGmail ? " Would you like to review Gmail enrichment for this person?" : "") };
  }catch(cause){
    if(cause instanceof ContactAssertionEmailConflictError)
      return {state:"answer" as const,message:"That email address is already associated with another saved person. Nothing was changed; your input is still here.",evidence:[],offline:false,retainInput:true};
    const failure=cause instanceof CapturePipelineError?cause.stage:stage;
    if(failure==="save"||failure==="confirm"){
      try{
        const savedPeople=await listRelationships();
        const correction=priorContactAssertionReceipt(savedPeople,input);
        if(correction.kind==="saved")return contactReceiptReply(correction.relationshipId,input.submissionId);
        const receipt=priorPastedReceipt(savedPeople,receiptInput);
        if(receipt.kind==="saved")return pastedReceiptReply(savedPeople,receipt);
      }catch{/* Cannot establish a receipt; never claim the write did not happen. */}
    }
    return {state:"failed" as const,stage:failure,message:captureFailureMessage(failure,cause instanceof CapturePipelineError?cause.modelFailure:captureModelFailure(cause))};
  }
}

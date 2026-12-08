"use server";

import { validatePastedObservations } from "../../../scripts/store-collections.mjs";
import { runManualSubmission } from "@/lib/manual-submission-flight";
import { requirePrivateAlphaRuntime } from "@/lib/private-alpha-runtime";

import { randomUUID } from "node:crypto";
import { attributedMeeting, conflictingParticipant, hasMeetingIntroduction, exportAssignment, framedMeeting, needsSpeakerLabels } from "@/lib/framed-meeting";
import { looksLikeMessageExchange } from "@/lib/message-exchange";
import { planMessageExchange } from "@/lib/message-exchange-plan";
import { extractAttributedTurns } from "@/lib/meeting-observations";
import { pastedSubmissionDigest, exactPreviouslyPastedConversation, pastedCaptureDestination } from "@/lib/pasted-submission";
import { introducedEmail, introducedEmailDate } from "@/lib/conversational-capture";
import { meetingExportDay, hasUncertainMeetingSpeakers, meetingHeaderDay, parseMeetingExport } from "@/lib/meeting-export";
import { confirmedContactMemory } from "@/lib/contact-assertions";
import { captureLocalDay } from "@/lib/capture-calendar";
import { CapturePipelineError, captureModelFailure } from "@/lib/capture-failure";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { PilotAnalysisResult } from "@/app/real-pilot/actions";
import type {
  RelationshipContextValue,
  RelationshipRoleValue,
} from "@/lib/inference-benchmark";
import type { DiscoveryCandidate } from "@/lib/gmail/discovery";
import { isLookupAddress } from "@/lib/gmail/messages";
import {
  removeDiscoveryExclusion,
  saveDiscoveryExclusion,
  type DiscoveryExclusionReason,
} from "@/lib/discovery-preferences";
import { inferInteractionWithOpenAI } from "@/lib/interaction-inference";
import { parsePastedConversation } from "@/lib/pasted-conversation";
import { reviewConnectionSubjects } from "@/lib/connection-subjects";
import {
  createDiscoveredRelationshipRecord,
  createManualRelationshipRecord,
  createRelationshipRecord,
  relationshipIntentionModes,
  replaceRelationshipIntention,
  replaceRelationshipLabels,
  type RelationshipSource,
  type RelationshipRecord,
  commitmentCompletionCandidates,
} from "@/lib/relationship-record";
import {
  editRelationshipField, saveDiscoveredPerson,
  getRelationship, listRelationships, pastedSubmissionTarget,
  listConnectionJourneys,
  saveInferredConversation,
  saveRelationship,
} from "@/lib/relationship-store";

type ReadyPilotAnalysis = Extract<PilotAnalysisResult, { kind: "ready" }>;

const contexts = new Set<RelationshipContextValue>([
  "Personal relationship",
  "Family",
  "Current coworker",
  "Former colleague",
  "Recruiter",
  "Service provider",
  "Professional contact",
]);

const roles = new Set<RelationshipRoleValue>([
  "Friend",
  "Mentor",
  "Mentee",
  "Advisor",
  "Sponsor",
  "Peer",
  "Collaborator",
]);

function ensureDevelopment() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("Relationship persistence is only enabled in local development.");
  }
}

export async function savePilotRelationship(result: ReadyPilotAnalysis) {
  ensureDevelopment();
  const sources: RelationshipSource[] = result.evidence.map((item) => ({
    id: item.id,
    source: "gmail",
    observedAt: item.date,
    label: "Approved Gmail correspondence",
  }));

  const record = createRelationshipRecord(result.personLabel, result.inference, sources);
  await saveRelationship(record);
  revalidatePath("/relationships");
  return { ok: true as const, id: record.id };
}

const exclusionReasons = new Set<DiscoveryExclusionReason>([
  "self",
  "close-family",
  "not-person",
  "out-of-scope",
]);

export async function excludeDiscoveredIdentity(
  address: string,
  reason: DiscoveryExclusionReason,
) {
  ensureDevelopment();
  const normalized = String(address ?? "").trim().toLowerCase();
  if (!isLookupAddress(normalized) || !exclusionReasons.has(reason)) {
    throw new Error("Discovery exclusion is invalid.");
  }
  await saveDiscoveryExclusion(normalized, reason);
  revalidatePath("/discover");
  return { ok: true as const };
}

export async function restoreDiscoveredIdentity(address: string) {
  ensureDevelopment();
  const normalized = String(address ?? "").trim().toLowerCase();
  if (!isLookupAddress(normalized)) throw new Error("Discovery identity is invalid.");
  await removeDiscoveryExclusion(normalized);
  revalidatePath("/discover");
  return { ok: true as const };
}

export async function saveDiscoveredRelationship(
  candidate: DiscoveryCandidate,
  selectedContexts: string[],
  selectedRoles: string[],
) {
  ensureDevelopment();

  const personLabel = String(candidate.name ?? "").trim();
  const address = String(candidate.address ?? "").trim().toLowerCase();
  if (!personLabel || !isLookupAddress(address)) {
    throw new Error("Discovery candidate is invalid.");
  }

  const contextValues = selectedContexts
    .filter((value): value is RelationshipContextValue =>
      contexts.has(value as RelationshipContextValue),
    );
  const roleValues = selectedRoles
    .filter((value): value is RelationshipRoleValue =>
      roles.has(value as RelationshipRoleValue),
    );

  const record = createDiscoveredRelationshipRecord(
    {
      personLabel,
      identity: {
        kind: "email",
        value: address,
        source: "gmail",
        label: personLabel,
      },
      lastObservedAt: /^\d{4}-\d{2}-\d{2}$/.test(candidate.lastExchange ?? "")
        ? candidate.lastExchange
        : null,
      uncertainty: [
        "Possible",
        "Two-way exchange observed",
        "Repeated correspondence observed",
      ].includes(candidate.uncertainty)
        ? candidate.uncertainty
        : "Possible",
      evidenceSummary: Array.isArray(candidate.reasons)
        ? candidate.reasons.slice(0, 4).map((reason) => String(reason).slice(0, 500))
        : [],
    },
    contextValues,
    roleValues,
  );

  const result = await saveDiscoveredPerson(record, address);
  revalidatePath("/relationships");
  revalidatePath("/discover");
  return { ok: true as const, ...result };
}

export async function updateRelationshipLabels(id: string, expected: string, formData: FormData) {
  requirePrivateAlphaRuntime();

  const contextValues = formData.getAll("context")
    .map((value) => String(value))
    .filter((value): value is RelationshipContextValue =>
      contexts.has(value as RelationshipContextValue),
    );
  const roleValues = formData.getAll("role")
    .map((value) => String(value))
    .filter((value): value is RelationshipRoleValue =>
      roles.has(value as RelationshipRoleValue),
    );

  const saved = await editRelationshipField(id, "labels", expected,
    record => replaceRelationshipLabels(record, contextValues, roleValues));
  if (!saved) redirect("/relationships/" + id + "?editConflict=labels");
  revalidatePath("/relationships");
  revalidatePath("/relationships/" + id);
  redirect("/relationships/" + id + "?labels=1");
}

export async function updateRelationshipIntention(id: string, expected: string, formData: FormData) {
  requirePrivateAlphaRuntime();

  const rawMode = formData.get("intentionMode");
  const rawOutcome = formData.get("desiredOutcome");
  if (typeof rawMode !== "string" || typeof rawOutcome !== "string") {
    throw new Error("Relationship intention form is invalid.");
  }
  const mode = rawMode.trim();
  if (mode !== "" && !relationshipIntentionModes.some((value) => value === mode)) {
    throw new Error("Unknown relationship intention mode.");
  }

  const saved = await editRelationshipField(id, "intention", expected, record => replaceRelationshipIntention(
    record,
    mode === "" ? null : mode as (typeof relationshipIntentionModes)[number],
    rawOutcome,
  ));
  if (!saved) redirect("/relationships/" + id + "?editConflict=intention");
  revalidatePath("/relationships");
  revalidatePath("/relationships/" + id);
  redirect("/relationships/" + id + "?intention=1");
}

export async function createManualRelationship(formData: FormData) {
  requirePrivateAlphaRuntime();
  const personLabel = String(formData.get("personLabel") ?? "").trim();
  if (!personLabel) throw new Error("Name is required.");

  const rawContext = String(formData.get("context") ?? "").trim();
  const rawRole = String(formData.get("role") ?? "").trim();
  const context = rawContext && contexts.has(rawContext as RelationshipContextValue)
    ? rawContext as RelationshipContextValue
    : undefined;
  const role = rawRole && roles.has(rawRole as RelationshipRoleValue)
    ? rawRole as RelationshipRoleValue
    : undefined;

  const record = createManualRelationshipRecord(personLabel, context, role);
  await saveRelationship(record);
  revalidatePath("/relationships");
  redirect("/relationships/" + record.id);
}

/** Shared persistence path; callers choose their navigation after success. */
export async function learnFromPastedConversation(id: string, formData: FormData) {
  requirePrivateAlphaRuntime();
  const record = await getRelationship(id);
  if (!record) throw new Error("Relationship not found.");
  return learnConversation(record, formData);
}

/** Explicitly named new person; do not create a placeholder if extraction fails. */
export async function learnFromNewPastedConversation(personLabel: string, formData: FormData) {
  requirePrivateAlphaRuntime();
  if (typeof personLabel !== "string" || !personLabel.trim() || personLabel.trim().length > 120 ||
      /[\x00-\x1f\x7f]/.test(personLabel)) throw new Error("Enter a valid name for the new person.");
  const requestId = formData.get("submissionId");
  if (typeof requestId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    throw new Error("A private save request identifier is required.");
  }
  const record: RelationshipRecord = { ...createManualRelationshipRecord(personLabel.trim()),
    id: requestId, personLabelAuthority: "user-confirmed" };
  return learnConversation(record, formData, true);
}

async function learnConversation(record: RelationshipRecord, formData: FormData, createNew = false) {
  const id = record.id;
  const { transcript, interactionDate, sourceLabel: pastedLabel } = parsePastedConversation({
    transcript: formData.get("transcript"),
    interactionDate: formData.get("interactionDate"),
    source: formData.get("source"),
  });

  const rawRequestId = formData.get("submissionId");
  const requestId = typeof rawRequestId === "string" && rawRequestId ? rawRequestId : undefined;
  if (requestId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    throw new Error("Invalid private save request identifier.");
  }
  const today = captureLocalDay(new Date().toISOString());
  const ownerName = process.env.RELATIONSHIP_USER_LABEL ?? "Jason";
  const offlinePreview = !process.env.OPENAI_API_KEY && process.env.NODE_ENV === "development" &&
    process.env.RA_DATASET_MODE === "fictional" && process.env.RA_STORAGE_BACKEND === "json";
  const selectedOwner = String(formData.get("ownerSpeaker") ?? "") || undefined;
  const message = looksLikeMessageExchange(transcript) ? planMessageExchange(transcript, await listRelationships(), today, ownerName, id,
    {relationshipId:id,ownerSpeaker:selectedOwner,interactionDate,reviewedOverlap:String(formData.get("reviewedOverlap") ?? "")}) : null;
  if (message && (message.state !== "ready" || createNew || !requestId || formData.get("source") !== "messages"))
    throw new CapturePipelineError("validate");
  const sourceLabel = message?.sourceLabel ?? pastedLabel;
  const frame = message ? null : framedMeeting(transcript) ?? exportAssignment(transcript,record.personLabel,ownerName,offlinePreview);
  if ((!frame && hasMeetingIntroduction(transcript)) || (frame && conflictingParticipant(frame,await listRelationships(),ownerName))) {
    throw new CapturePipelineError("validate");
  }
  const alternative = frame && frame.name.toLowerCase() !== record.personLabel.toLowerCase();
  if (alternative && (createNew || formData.get("matchedFrameId") !== record.id ||
      (await listRelationships()).some(person=>person.personLabel.toLowerCase()===frame.name.toLowerCase()))) {
    throw new CapturePipelineError("validate");
  }
  const ownerSpeaker = message?.owner ?? selectedOwner;
  const turns = message ? message.dialogue : frame && attributedMeeting(frame, ownerSpeaker, ownerName);
  if (frame && !turns || !message && !frame && ownerSpeaker || interactionDate > today) throw new CapturePipelineError("validate");
  // Indented continuations keep clipboard paragraphs within their original turn
  // for the interpreter. The offline sentence grammar consumes one line per turn.
  const grammarTurns = message ? message.dialogue.replace(/\n  [ \t]*/g, " ") : turns;
  const observations = grammarTurns != null ? extractAttributedTurns(grammarTurns) : null;
  const email = introducedEmail(transcript);
  if (!message && !frame && !email && needsSpeakerLabels(transcript,record.personLabel,ownerName)) throw new CapturePipelineError("validate");
  const headerDay = frame ? meetingExportDay(frame.date || frame.headerDate,today) : email ? introducedEmailDate(email.dateText, today) : meetingHeaderDay(transcript, today);
  const hasDatedHeader = Boolean(frame?.date || frame?.headerDate || email?.dateText || (!email && parseMeetingExport(transcript)?.dateText));
  const conflictingDate = (headerDay ? headerDay.day !== interactionDate : hasDatedHeader) ||
    !!(frame?.headerDate && meetingExportDay(frame.headerDate,today)?.day !== interactionDate);
  const source: RelationshipSource = {
    id: "pasted:" + (requestId ?? randomUUID()),
    source: "manual",
    observedAt: interactionDate,
    label: sourceLabel,
    ...(headerDay?.assumedYear?{assumedMeetingYear:true as const}:{}),
    ...(conflictingDate ? { uncertainInteractionDate: true as const } : {}),
    ...(observations?.owner.length ? {ownerObservations: observations.owner} : {}),
    ...(!message && !turns && hasUncertainMeetingSpeakers(transcript)?{speakerAttribution:"uncertain" as const}:{}),
    ...(requestId ? { submissionDigest: pastedSubmissionDigest({ interactionDate, sourceLabel, transcript, ownerSpeaker,
        ...(createNew ? { newPersonLabel: record.personLabel } : {}) }) } : {}),
  };

  const binding = JSON.stringify([requestId, id, createNew, record.personLabel, ownerName, source.submissionDigest,
    pastedLabel, ownerSpeaker, alternative ? frame.name : null, message?.overlapIds]);
  return runManualSubmission(requestId, binding, async () => {
    const existing = requestId ? await pastedSubmissionTarget(id,requestId) : record;
    if (!createNew && existing?.personLabel !== record.personLabel) throw new CapturePipelineError("validate");
    const prior = existing?.sources.find(item=>item.id===source.id);
    if(prior){
      if(!requestId||!source.submissionDigest||prior.submissionDigest!==source.submissionDigest)
        throw new CapturePipelineError("validate");
      return {relationshipId:id,sourceId:prior.id};
    }
    if(createNew&&existing)throw new CapturePipelineError("validate");
    // Protect an exact manual re-paste after a page reload, without another
    // extraction call. Original new-person digests also bind the supplied name.
    const repeated=!createNew&&requestId&&existing?exactPreviouslyPastedConversation(existing,{transcript,interactionDate,sourceLabel,ownerSpeaker}):undefined;
    if(repeated)return {relationshipId:id,sourceId:repeated.id};
    const otherSpeakerDigests = message ? message.labels.filter(label=>label!==ownerSpeaker)
      .map(label=>pastedSubmissionDigest({transcript,interactionDate,sourceLabel,ownerSpeaker:label})) : frame ? frame.labels.filter(label=>label!==ownerSpeaker && attributedMeeting(frame,label,ownerName) && attributedMeeting(frame,label,ownerName)!==turns)
      .flatMap(label => [undefined,record.personLabel].map(newPersonLabel=>pastedSubmissionDigest({transcript,interactionDate,sourceLabel,ownerSpeaker:label,newPersonLabel}))) : [];
    if (existing?.sources.some(s=>s.submissionDigest && otherSpeakerDigests.includes(s.submissionDigest))) throw new CapturePipelineError("validate");
    const apiKey = process.env.OPENAI_API_KEY ?? "";
    const local = message && !turns ? observations : !apiKey && observations && process.env.NODE_ENV === "development" &&
      process.env.RA_DATASET_MODE === "fictional" && process.env.RA_STORAGE_BACKEND === "json" ? observations : null;
    if (!apiKey && !local) throw new CapturePipelineError("extract");

    const candidates = source.speakerAttribution === "uncertain" || source.assumedMeetingYear || source.uncertainInteractionDate || interactionDate > today
      ? [] : commitmentCompletionCandidates(record, interactionDate);
    const candidateTokens = new Map(candidates.map(({ loop, token }) => [loop, token]));
    const result = local ?? await inferInteractionWithOpenAI({
      personLabel: record.personLabel,
      interactionDate,
      transcript: turns ?? transcript,
      sourceLabel,
      // Withdrawn promises are matched locally. Only active loops below enter the model request.
      completionCandidates: candidates.map(({ token, loop, latestPromiseDay, historyItem }) =>
        ({ token, ...loop, latestPromiseDay, withdrawn: Boolean(historyItem) })),
      currentMemory: {
        confirmedContactValues: confirmedContactMemory(record,captureLocalDay(new Date().toISOString())),
        durableFacts: record.durableFacts.map(({ id, category, label, value }) => ({
          id,
          category,
          label,
          value,
        })),
        activeThreads: record.activeThreads.map(({ id, topic, state }) => ({
          id,
          topic,
          state,
        })),
        openLoops: record.openLoops.map(loop => ({
          commitment: loop.commitment, owner: loop.owner, status: loop.status,
          completionToken: candidateTokens.get(loop),
        })),
        // Only explicitly confirmed labels have authority in subsequent inference.
        confirmedLabels: {
          contexts: record.labelAuthority === "user-confirmed" ? record.relationshipContexts : [],
          roles: record.labelAuthority === "user-confirmed" ? record.relationshipRoles : [],
        },
      },
    }, {
      apiKey,
      model: process.env.OPENAI_RELATIONSHIP_MODEL,
    }).catch(error=>{throw new CapturePipelineError("extract",captureModelFailure(error));});

    // A replay with this same request ID never recreates sourced memory, and
    // the merge uses the freshest committed relationship record.
    if (message) {
      source.messageExchange = {localTime:message.localTime,topics:result.extraction.activeThreads.map(({topic,state})=>({topic,state}))};
      // A model-issued ID cannot turn this independent report into a correction.
      for (const fact of result.extraction.durableFacts) fact.existingFactId = "";
    } else {
      // Keep complete, short derived observations only. Never store the paste,
      // the model response, or a truncated claim with a different meaning.
      const short = (s: string) => typeof s === "string" && !!s.trim() && s.length <= 500;
      source.pastedObservations = {
        topics: result.extraction.activeThreads.filter(t => short(t.topic) && short(t.state)).slice(0,20)
          .map(({topic,state}) => ({topic,state})),
        facts: result.extraction.durableFacts.filter(f => short(f.label) && short(f.value)).slice(0,20)
          .map(({category,label,value}) => ({category,label,value})),
      };
      if (source.pastedObservations.topics.length < result.extraction.activeThreads.length ||
          source.pastedObservations.facts.length < result.extraction.durableFacts.length) source.pastedObservations.limited = true;
      try { validatePastedObservations(source); } catch { throw new CapturePipelineError("extract"); }
    }
    const saved=await saveInferredConversation(id, result.extraction, source, requestId, createNew ? record : undefined,
      {expectedLabel:record.personLabel,alternateName:alternative ? frame.name : undefined,otherSpeakerDigests,overlapIds:message?.overlapIds})
      .catch(()=>{throw new CapturePipelineError("save");});

    try{
      revalidatePath("/relationships");
      revalidatePath("/relationships/" + id);
    }catch{throw new CapturePipelineError("confirm");}
    return { relationshipId: id, sourceId:saved.sourceId };
  });
}

/** Retain the old form's redirect, but only after its shared write completes. */
export async function addTranscriptInteraction(id: string, formData: FormData) {
  const { relationshipId,sourceId } = await learnFromPastedConversation(id, formData);
  redirect(pastedCaptureDestination(relationshipId,sourceId));
}


/** On-demand ideas only. No raw transcripts, sent messages, or saved recommendations. */
export async function reviewRelationshipConnection(id: string) {
  requirePrivateAlphaRuntime();
  const record = await getRelationship(id);
  if (!record) throw new Error("Relationship not found.");

  const timeZone = process.env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver";
  const reviewedAt = new Intl.DateTimeFormat("sv-SE", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());

  const journeys = await listConnectionJourneys(id);
  return reviewConnectionSubjects(record, {
    apiKey: process.env.OPENAI_API_KEY ?? "",
    model: process.env.OPENAI_RELATIONSHIP_MODEL,
    userLabel: process.env.RELATIONSHIP_USER_LABEL ?? "Jason",
    reviewedAt,
    excludedBasisIds: journeys.map((item) => item.basisId).filter(Boolean),
  });
}

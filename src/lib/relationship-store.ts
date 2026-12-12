import {authoredNoteEligible, encounterLabel} from "./authored-note";
import {suggestHomePerson} from "./home-identity";
import {invalidateFictionalReviews} from "./fictional-review";
import { possibleIntroduction, type SourceChoice } from "./private-introduction";
import { earlierRelatedMoment, type EarlierMoment } from "./related-moment";
import "server-only";
import { sameDayConversationSources, overlapVersion } from "./pasted-submission";
import { relationshipMemoryVersion } from "./relationship-memory-version";
import { checkWritePermission } from "./granola/write-permission";
import { pilotRequested } from "./granola/mode";
import { planGranolaRemoval } from "./granola/removal";
import { retainGranolaObservations } from "./granola/observations";
import { inspectImport, type ImportIdentity } from "./granola/receipts";
import { GranolaError } from "./granola/reader";
import { cache } from "react";
import { isSupabaseStorageEnabled, readSupabaseDocument, mutateSupabaseDocument } from "./supabase-document-store";
import { mkdir, readFile, rename, open, unlink, rmdir } from "node:fs/promises";
import { validateRecordCollections, validSourceReference } from "../../scripts/store-collections.mjs";
import { assertDatasetPurpose } from "../../scripts/dataset-profile.mjs";
import path from "node:path";
import {
  applyCaptureExtraction,
  connectedPeopleFromCaptures,
  dismissCapturedConnection,
  isCaptureForRelationship,
  newCaptureEvent,
  newImageCaptureEvent,
  resolveCapturePerson,
  sharedHouseholdContextFromCaptures,
  type CaptureEvent,
  type CaptureExtraction,
} from "./capture";
import { ownerObservation, type OwnerObservation } from "./meeting-observations";
import { householdProposal, type HouseholdReview } from "./household-clarification";
import { captureLocalDay,localCaptureEvidence } from "./capture-calendar";
import { relationshipEditBasis, type EditableRelationshipField, createManualRelationshipRecord, commitmentCompletionCandidates, correctActionableMemory, mergeInteractionIntoRelationship, type InteractionExtraction,
  type RelationshipSource, type ActionableMemoryTarget,
  type ActionableMemoryDisposition, type RelationshipRecord } from "./relationship-record";
import { createPersonalMoment, type PersonalMoment, type PersonalMomentInput } from "./personal-moment";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { buildConnectionCandidates, dismissConnectionCandidate } from "./connection-subjects";
import { applyCadencePreference, dismissCadenceCycle, relationshipToday } from "./relationship-cadence";
import { earlierRoleIntention, roleEventHref, roleOpportunities, type RoleAcceptance } from "./role-acceptance";
import { selectHomeOpportunities } from "./home-view";
import { prepareConversation,type PreparationParagraph } from "./dialogue-recall";
import { calendarWhen, calendarIdentityCurrent, freshCalendarCoverage, type PreparationGrant, type CalendarBinding, type SelectedEvent, type CalendarReview } from "./selected-calendar";
import { connectedPreview, eligiblePlanDay, requireConnectedPreview, selectHomePlanConnections, type PlanDecision } from "./connected-plan";
import { homeOpportunityToken, applyHomeOpportunityFeedback, applyHomeDismissalFollowup, homeDismissalReceipt, type HomeFeedbackDecision, type HomeDismissalReceipt, type HomeDismissalFollowup } from "./home-opportunity-feedback";
import { looksLikePastedConversation } from "./conversational-capture";
import { applyPersonImportMemory, assessPersonImportMemory, hasPersonImportAddressConflict, type PersonImportMemoryInput } from "./gmail/person-import-memory";
import { planGmailMemoryRemoval } from "./gmail/person-import-removal";
import { applyContactAssertion, priorContactAssertionReceipt, parseContactAssertions, ContactAssertionChangedError, ContactAssertionEmailConflictError } from "./contact-assertions";
import {
  addConnectionEvent, makeConnectionJourney, type ConnectionJourney,
  type ConfirmedConnectionEvent,
} from "./connection-journey";

type StoreFile = {
  version: 1;
  roleAcceptances?: RoleAcceptance[];
  calendarPreparation?: PreparationGrant;
  relationships: RelationshipRecord[];
  // Optional in older version-1 files. No destructive migration required.
  captures: CaptureEvent[];
  // Optional in earlier version-1 files; add without rewriting old identities or memories.
  moments: PersonalMoment[];
  // Optional on old v1 JSON stores; added without rewriting any existing data.
  connectionJourneys: ConnectionJourney[];
};

let mutationQueue: Promise<unknown> = Promise.resolve();

function storePath() {
  const root = path.join(process.cwd(), ".data");
  return {
    root,
    file: path.join(process.cwd(), ".data", "relationships.json"),
  };
}

function emptyStore(): StoreFile {
  return { version: 1, relationships: [], captures: [], moments: [], connectionJourneys: [] };
}

function normalizeStore(raw: unknown): StoreFile {
  if (!raw || typeof raw !== "object") throw new Error("Unsupported relationship store format.");
  const parsed = raw as StoreFile;
  if (parsed.version !== 1 || !Array.isArray(parsed.relationships)) {
    throw new Error("Unsupported relationship store format.");
  }
  function collection<T>(value: T[] | undefined, label: string): T[] {
    if (value === undefined) return [];
    if (!Array.isArray(value)) throw new Error("Unsupported " + label + " store format.");
    return value;
  }
  if (parsed.roleAcceptances !== undefined) collection(parsed.roleAcceptances, "role update");
  const captures = collection(parsed.captures, "captures");
  const moments = collection(parsed.moments, "personal moments");
  const connectionJourneys = collection(parsed.connectionJourneys, "connection journal");
  validateRecordCollections(parsed);
  return {
    ...parsed, captures, moments, connectionJourneys,
    relationships: parsed.relationships.map((relationship) => ({
      ...relationship,
      identities: collection(relationship.identities, "identities"),
      relationshipContexts: collection(relationship.relationshipContexts, "relationship contexts"),
      relationshipRoles: collection(relationship.relationshipRoles, "relationship roles"),
      labelAuthority: relationship.labelAuthority ?? "legacy-unverified",
      inferredRelationshipContexts: collection(relationship.inferredRelationshipContexts, "inferred contexts"),
      inferredRelationshipRoles: collection(relationship.inferredRelationshipRoles, "inferred roles"),
    })),
  };
}

async function readStore(): Promise<StoreFile> {
  if (isSupabaseStorageEnabled()) {
    const snapshot = await readSupabaseDocument();
    return normalizeStore(snapshot?.document ?? emptyStore());
  }
  const target = storePath();
  try {
    const raw = await readFile(/* turbopackIgnore: true */ target.file, "utf8");
    const document = JSON.parse(raw);
    assertDatasetPurpose(document, "fictional");
    return normalizeStore(document);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return emptyStore();
    throw error;
  }
}

async function mutateLocalStore<T>(update: (store: StoreFile) => T | Promise<T>, beforeCommit?:()=>void) {
  const target = storePath();
  await mkdir(target.root, { recursive: true, mode: 0o700 });
  const lock = target.file + ".lock";
  try {
    await mkdir(lock, { mode: 0o700 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "EEXIST") {
      throw new Error("The local store is locked by another writer. Check the writer before retrying.");
    }
    throw error;
  }
  try {
    const store = await readStore();
    const result = await update(store);
    const temporary = path.join(lock, "pending");
    const file = await open(temporary, "wx", 0o600);
    try {
      try {
        await file.writeFile(JSON.stringify(store, null, 2));
        await file.sync();
      } finally {
        await file.close();
      }
      beforeCommit?.();
      await rename(temporary, target.file);
      const directory = await open(/* turbopackIgnore: true */ target.root, "r");
      try { await directory.sync(); } finally { await directory.close(); }
    } finally {
      await unlink(temporary).catch((error) => { if (error.code !== "ENOENT") throw error; });
    }
    return result;
  } finally {
    await rmdir(lock);
  }
}

function mutateStore<T>(update: (store: StoreFile) => T | Promise<T>, beforeCommit?:()=>void): Promise<T> {
  // Serialize local, single-process writes so two quick saves do not overwrite each other.
  const result = mutationQueue.then(async () => {
    if (isSupabaseStorageEnabled()) {
      return mutateSupabaseDocument((raw) => normalizeStore(raw ?? emptyStore()), update, beforeCommit);
    }
    return mutateLocalStore(update,beforeCommit);
  });
  mutationQueue = result.then(() => undefined, () => undefined);
  return result;
}

function validateSubmissionId(id?: string) {
  if (id !== undefined && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    throw new Error("Invalid private save request identifier.");
  }
}
type SubmissionKind = "pasted" | "contact-assertion" | "profile" | "role-update" | "introduction" | "household" | "capture" | "moment";

/** One submission key identifies a single retention path and person. Runs
 * inside the mutation so concurrent requests cannot reuse it across paths. */
function checkSubmissionScope(store: StoreFile, id:string | undefined, kind:SubmissionKind, personId?:string | null) {
  if (!id) return;
  const prefixes = ["pasted", "contact-assertion", "profile", "role-update", "introduction", "household"];
  // Keep original v1 spellings readable. A differently cased spelling of an
  // already-used UUID must never mint another receipt, even on the same path.
  const conflicts = (saved: string | undefined, sameScope: boolean) =>
    saved?.toLowerCase() === id.toLowerCase() && (saved !== id || !sameScope);
  const collision = store.roleAcceptances?.some(event => event.requests.some(request =>
    conflicts(request.id, kind === "role-update" && request.scope === (personId ?? "home")))) ||
    store.captures.some(c => conflicts(c.requestId, kind === "capture" && c.contextRelationshipId === personId)) ||
    store.moments.some(m => conflicts(m.requestId, kind === "moment")) ||
    store.relationships.some(p => p.sources.some(source => {
      const separator = source.id.indexOf(":");
      const prefix = source.id.slice(0, separator);
      return prefixes.includes(prefix) && conflicts(source.id.slice(separator + 1), prefix === kind && p.id === personId);
    }));
  if (collision) throw new Error("This save request belongs to different material.");
}

function validDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === value;
}

export async function listRelationships() {
  return sortedRelationships(await readStore());
}

function sortedRelationships(store:StoreFile) {
  return [...store.relationships].sort((a, b) => a.personLabel.localeCompare(b.personLabel));
}

export async function getRelationship(id: string) {
  const store = await readStore();
  return store.relationships.find((relationship) => relationship.id === id) ?? null;
}

/** Read-only preflight after acquiring the worker's in-flight submission.
 * The final mutation repeats the scope and identity checks against fresh data. */
export async function pastedSubmissionTarget(id:string, requestId:string) {
  const store = await readStore();
  checkSubmissionScope(store,requestId,"pasted",id);
  return store.relationships.find(person => person.id === id);
}

// React shares validated reads only within the current server render. Actions
// and the mutation queue always read the active backend afresh.
const readRenderStore = cache(readStore);

export async function renderPersonalWorkspace() {
  const store = await readRenderStore();
  return {
    moments: [...store.moments].sort((a,b) => b.createdAt.localeCompare(a.createdAt)),
    people: sortedRelationships(store),
    events: store.roleAcceptances?.filter(event => !event.retracted) ?? [],
    calendarGrant: connectedPreview() ? store.calendarPreparation ?? null : null,
    journeys: store.connectionJourneys,
  };
}

export async function renderPersonChoices() {
  return sortedRelationships(await readRenderStore()).map(p => ({id:p.id,label:p.personLabel}));
}

export async function directorySnapshot(forRender = false) {
  const store = forRender ? await readRenderStore() : await readStore();
  return {relationships:sortedRelationships(store),captures:store.captures,recentCaptures:recentCaptures(store)};
}

export async function renderPersonDetail(id:string) {
  const store = await readRenderStore();
  const person = store.relationships.find(p=>p.id===id);
  if (!person) return null;
  return {person,capturedNotes:capturesFor(store,id),journeys:journeysFor(store,id),
    connectedPeople:connectionsFor(store,id),sharedHouseholdContext:householdFor(store,id)};
}

function insertRelationship(store: StoreFile, record: RelationshipRecord) {
  if (store.relationships.some(person => person.id.toLowerCase() === record.id.toLowerCase())) {
    throw new Error("This relationship already exists. Review the saved record.");
  }
  store.relationships.push(record);
  return record;
}

/** Creation only. An existing person's record must be edited inside mutateStore. */
export async function saveRelationship(record: RelationshipRecord) {
  return mutateStore(store => insertRelationship(store, record));
}

export async function saveDiscoveredPerson(record: RelationshipRecord, address: string) {
  return mutateStore(store => {
    const prior = store.relationships.find(person => person.identities.some(identity =>
      identity.kind === "email" && identity.source === "gmail" && identity.value.trim().toLowerCase() === address));
    if (prior) return { id: prior.id, existing: true };
    return { id: insertRelationship(store, record).id, existing: false };
  });
}

class FieldChanged extends Error {}

export async function editRelationshipField(id: string, field: EditableRelationshipField, expected: string,
  apply: (current: RelationshipRecord) => RelationshipRecord) {
  try {
    await mutateStore(store => {
      const index = store.relationships.findIndex(person => person.id === id);
      if (index < 0) throw new Error("Relationship not found.");
      const current = store.relationships[index];
      if (relationshipEditBasis(current, field) !== expected) throw new FieldChanged();
      store.relationships[index] = apply(current);
    });
    return true;
  } catch (error) {
    if (error instanceof FieldChanged) return false;
    throw error;
  }
}

/** An explicit request ID is retried atomically, never recreated after a lost response. */
export async function saveCaptureWithReceipt(
  note: string, contextRelationshipId: string | null = null,
  options: { requestId?: string; reportedInteractionAt?: string; submissionDigest?: string } = {},
) {
  validateSubmissionId(options.requestId);
  if (options.reportedInteractionAt && !validDay(options.reportedInteractionAt)) {
    throw new Error("Invalid reported conversation date.");
  }
  const event = newCaptureEvent(note, contextRelationshipId, new Date(), options);
  return mutateStore((store) => {
    const id = options.requestId;
    checkSubmissionScope(store,id,"capture",contextRelationshipId);
    if (id) {
      const existing = store.captures.find((capture) => capture.requestId === id);
      if (existing) {
        if ((existing.submissionDigest && existing.submissionDigest !== options.submissionDigest) || existing.source === "user-image" || existing.note !== event.note ||
            existing.contextRelationshipId !== contextRelationshipId ||
            (existing.reportedInteractionAt ?? "") !== (options.reportedInteractionAt ?? "")) {
          throw new Error("This save request was already used for different text.");
        }
        return {event: existing, replayed: true};
      }

    }
    const index = contextRelationshipId
      ? store.relationships.findIndex((record) => record.id === contextRelationshipId) : -1;
    if (contextRelationshipId && index < 0) {
      throw new Error("The selected relationship was not found.");
    }
    store.captures.push(event);
    if (index >= 0 && options.reportedInteractionAt) {
      const person = store.relationships[index];
      const day = options.reportedInteractionAt;
      const sourceId = "capture:" + event.id;
      store.relationships[index] = {
        ...person,
        updatedAt: event.capturedAt,
        lastInteractionAt: person.lastInteractionAt && person.lastInteractionAt > day
          ? person.lastInteractionAt : day,
        sources: person.sources.some((source) => source.id === sourceId)
          ? person.sources : [...person.sources, {
            id: sourceId, source: "capture", observedAt: day,
            label: "Your note about a reported conversation",
          }],
      };
    }
    return {event, replayed: false};
  });
}

/** Keep the receipt's original scope in its digest. A later explicit person
 * assignment must not change the result of retrying a lost response. */
export async function rememberAuthoredNote(note:string, requestId:string, scope:{id:string;label:string}|null) {
  if (!requestId || typeof note !== "string" || !authoredNoteEligible(note)) throw Error("Enter your own note. Review copied material as a conversation.");
  validateSubmissionId(requestId);
  const digest = createHash("sha256").update(JSON.stringify(["authored", note.trim(), scope?.id ?? null, scope?.label ?? null])).digest("hex");
  const event = newCaptureEvent(note, scope?.id ?? null, new Date(), {requestId, submissionDigest:digest});
  return mutateStore(store => {
    const previous = store.captures.find(c => c.requestId === requestId);
    if (previous?.submissionDigest === digest) return previous;
    checkSubmissionScope(store,requestId,"capture",scope?.id ?? null);
    if (previous) throw Error("This request already has a different receipt.");
    if (scope) {
      const people = store.relationships.map(p => ({id:p.id, label:p.personLabel}));
      const hint = suggestHomePerson(note, people);
      const named = encounterLabel(note).toLowerCase();
      const label = scope.label.toLowerCase();
      if (!people.some(p => p.id === scope.id && p.label === scope.label) || hint.ambiguous ||
          hint.id && hint.id !== scope.id || named && named !== label && named !== label.split(" ")[0]) {
        throw Error("Check the person for this note. Your draft is still here.");
      }
    }
    store.captures.push(event);
    return event;
  });
}

/** Create or choose the relationship and link the existing note in one revision. */
export async function assignAuthoredNote(id:string, target:string, label:string) {
  return mutateStore(store => {
    const capture = store.captures.find(c => c.id === id && c.source === "user-text" && c.status === "pending");
    if (!capture || capture.contextRelationshipId || !target) throw Error("Review the current saved note.");
    let person = store.relationships.find(p => p.id === target);
    if (target === "__new__") {
      if (!label.trim() || label.length > 120 || /[\x00-\x1f\x7f]/.test(label) ||
          store.relationships.some(p => p.personLabel.toLowerCase() === label.trim().toLowerCase())) {
        throw Error("Choose the existing record or a distinguishing name.");
      }
      person = createManualRelationshipRecord(label.trim());
      person.personLabelAuthority = "user-confirmed";
      store.relationships.push(person);
    }
    if (!person) throw Error("The selected record changed.");
    capture.contextRelationshipId = person.id;
    return person.id;
  });
}

export async function saveNewCapture(...args: Parameters<typeof saveCaptureWithReceipt>) {
  return (await saveCaptureWithReceipt(...args)).event;
}

export async function readHomeSubmission(id: string) {
  const store = await readStore();
  return {
    people: [...store.relationships].sort((a, b) => a.personLabel.localeCompare(b.personLabel)),
    capture: store.captures.find(item => item.requestId === id),
    moment: store.moments.find(item => item.requestId === id),
  };
}

function previousImage(store:StoreFile, requestId:string, personId:string | null) {
  checkSubmissionScope(store,requestId,"capture",personId);
  const prior=store.captures.find(c=>c.requestId===requestId);
  if(prior && prior.source!=="user-image") throw new Error("This save request belongs to different material.");
  return prior;
}
export async function previousImageReceipt(requestId:string, personId:string | null) {
  validateSubmissionId(requestId);
  return previousImage(await readStore(),requestId,personId)?.id;
}

export async function saveNewImageCapture(
  input: { note: string; sourceText: string; visualDetails: string },
  contextRelationshipId: string | null = null, requestId?:string, expectedLabel?:string,
) {
  validateSubmissionId(requestId);
  const event = newImageCaptureEvent(input, contextRelationshipId);
  if (requestId) event.requestId=requestId;
  return mutateStore((store) => {
    const prior=requestId && previousImage(store,requestId,contextRelationshipId);
    if(prior) return prior;
    if (contextRelationshipId && !store.relationships.some((record) => record.id === contextRelationshipId && (!expectedLabel || record.personLabel===expectedLabel))) {
      throw new Error("The selected relationship was not found.");
    }
    store.captures.push(event);
    return event;
  });
}

export async function getCapture(id: string) {
  const store = await readStore();
  return store.captures.find((event) => event.id === id) ?? null;
}

export async function listCapturesForRelationship(relationshipId: string) {
  return capturesFor(await readStore(),relationshipId);
}

function capturesFor(store: StoreFile, relationshipId: string) {
  return store.captures.filter((event) => isCaptureForRelationship(event, relationshipId))
    .sort((a, b) => b.capturedAt.localeCompare(a.capturedAt));
}

export async function listConnectedPeopleForRelationship(relationshipId: string) {
  return connectionsFor(await readStore(),relationshipId);
}

function connectionsFor(store: StoreFile, relationshipId: string) {
  const known = new Map(store.relationships.map((record) => [record.id, record]));
  return connectedPeopleFromCaptures(store.captures, relationshipId).flatMap((connection) => {
    const related = known.get(connection.relatedRelationshipId);
    return related ? [{ ...connection, related }] : [];
  });
}

export async function listSharedHouseholdContextForRelationship(relationshipId: string) {
  return householdFor(await readStore(),relationshipId);
}

function householdFor(store: StoreFile, relationshipId: string) {
  const known = new Map(store.relationships.map((record) => [record.id, record]));
  return sharedHouseholdContextFromCaptures(store.captures, relationshipId).flatMap((context) => {
    const via = known.get(context.viaRelationshipId);
    return via ? [{ ...context, via }] : [];
  });
}

export async function listRecentCaptures() {
  return recentCaptures(await readStore());
}

function recentCaptures(store:StoreFile) {
  return [...store.captures].sort((a, b) => b.capturedAt.localeCompare(a.capturedAt)).slice(0, 8);
}

export async function saveCaptureInterpretation(id: string, extraction: CaptureExtraction, expectedScope?:string|null) {
  return mutateStore((store) => {
    const index = store.captures.findIndex((event) => event.id === id);
    if (index < 0) throw new Error("Saved note not found.");
    if (expectedScope !== undefined && store.captures[index].contextRelationshipId !== expectedScope) throw Error("The person for this note changed.");
    const updated = applyCaptureExtraction(store.captures[index], extraction, store.relationships);
    store.captures[index] = updated.event;
    store.relationships = updated.relationships;
    return updated.event;
  });
}

export async function saveCapturePersonResolution(id: string, personIndex: number, selectedId: string) {
  return mutateStore((store) => {
    const index = store.captures.findIndex((event) => event.id === id);
    if (index < 0) throw new Error("Saved note not found.");
    const updated = resolveCapturePerson(store.captures[index], personIndex, selectedId, store.relationships);
    store.captures[index] = updated.event;
    store.relationships = updated.relationships;
    return updated.event;
  });
}

export async function saveConnectionDismissal(captureId: string, connectionId: string, relationshipId: string) {
  return mutateStore((store) => {
    const index = store.captures.findIndex((event) => event.id === captureId);
    if (index < 0) throw new Error("Saved note not found.");
    const updated = dismissCapturedConnection(store.captures[index], connectionId, relationshipId);
    const original = (store.captures[index].connections ?? []).find((link) => link.id === connectionId)!;
    // Dismiss all existing evidence for this same inferred link so an older suggestion
    // does not reappear immediately. The source notes themselves remain untouched.
    store.captures = store.captures.map((event, i) => ({
      ...(i === index ? updated : event),
      connections: ((i === index ? updated : event).connections ?? []).map((link) => {
        const samePair = (link.firstRelationshipId === original.firstRelationshipId &&
          link.secondRelationshipId === original.secondRelationshipId) ||
          (link.firstRelationshipId === original.secondRelationshipId &&
            link.secondRelationshipId === original.firstRelationshipId);
        return samePair && link.kind === original.kind ? { ...link, dismissed: true } : link;
      }),
    }));
    return updated;
  });
}


/** User-side moments are separate from third-party encounter/relationship memories. */
export async function listPersonalMoments() {
  const store = await readStore();
  return [...store.moments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getPersonalMoment(id: string) {
  const store = await readStore();
  return store.moments.find((moment) => moment.id === id) ?? null;
}

export async function savePersonalMoment(input: PersonalMomentInput): Promise<PersonalMoment & {relatedMoment?:EarlierMoment;replayed?:true}> {
  validateSubmissionId(input.requestId);
  const moment = createPersonalMoment(input);
  return mutateStore((store) => {
    checkSubmissionScope(store,input.requestId,"moment");
    if (input.requestId) {
      const existing = store.moments.find((item) => item.requestId === input.requestId);
      if (existing) {
        if (!matchesSubmittedDescription(existing, moment.description) || existing.declaration !== moment.declaration ||
            existing.reflection !== moment.reflection || existing.url !== moment.url ||
            (existing.submittedConsideration ?? existing.consideration) !== moment.consideration ||
            (existing.submissionDigest && existing.submissionDigest !== moment.submissionDigest)) {
          throw new Error("This save request was already used for different text.");
        }
        return {...existing,replayed:true as const};
      }

    }
    const earlier = earlierRelatedMoment(moment,store.moments.filter(m=>!m.selectedEvent && !m.submissionDigest?.startsWith("home-plan:")));
    store.moments.push(moment);
    if (!earlier) return moment;
    return {...moment,relatedMoment:{id:earlier.id,day:captureLocalDay(earlier.createdAt),
      preview:earlier.description.length > 120 ? earlier.description.slice(0,117)+"…" : earlier.description}};
  });
}


function descriptionHash(text: string) {
  return createHash("sha256").update(text).digest("hex");
}

function matchesSubmittedDescription(moment: PersonalMoment, text: string) {
  return moment.submittedDescriptionHash ? descriptionHash(text) === moment.submittedDescriptionHash : moment.description === text;
}

export function momentWordingVersion(moment: PersonalMoment) {
  return descriptionHash(JSON.stringify([savedPlanBinding(moment), moment.correctedAt, moment.homePlan, moment.declaration]));
}

export async function reviseMomentWording(id: string, version: string, wording: string) {
  const description = wording.trim();
  if (description.length > 3000 || !authoredNoteEligible(description)) throw Error("Enter your own statement.");
  return mutateStore(store => {
    const moment = store.moments.find(item => item.id === id);
    if (!moment || moment.selectedEvent || (!moment.homePlan && moment.submissionDigest?.startsWith("home-plan:")) ||
        momentWordingVersion(moment) !== version) throw Error("This saved record changed.");
    if (moment.homePlan) {
      requireConnectedPreview();
      if (description.length > 140 || !eligiblePlanDay(moment.homePlan.day, relationshipToday())) throw Error("This plan needs a new dated review.");
    }
    if (description === moment.description) return moment.id;
    if (moment.requestId) moment.submittedDescriptionHash ??= descriptionHash(moment.description);
    moment.description = description;
    moment.correctedAt = new Date().toISOString();
    if (moment.homePlan) delete moment.homePlan.feedback;
    if (connectedPreview()) invalidateFictionalReviews("saved-plan", id);
    return moment.id;
  });
}

/** Changing eligibility is a local choice; it never initiates an AI review. */
export async function setPersonalMomentConsideration(
  id: string,
  consideration: PersonalMoment["consideration"],
) {
  if (consideration !== "private" && consideration !== "consider-people") {
    throw new Error("Invalid moment consideration choice.");
  }
  return mutateStore((store) => {
    const index = store.moments.findIndex((moment) => moment.id === id);
    if (index < 0) throw new Error("Saved moment not found.");
    const current = store.moments[index];
    if (current.homePlan || current.selectedEvent || current.submissionDigest?.startsWith("home-plan:")) throw Error("Use the original plan review to change its purpose.");
    if(connectedPreview() && current.consideration!==consideration) invalidateFictionalReviews("saved-plan",id);
    store.moments[index] = { ...current, consideration,
      ...(current.requestId ? { submittedConsideration: current.submittedConsideration ?? current.consideration } : {}),
    };
    return store.moments[index];
  });
}


/**
 * Intentionally recorded one-to-one connections. Suggested ideas are not
 * evidence of an action, and no contact channels are queried or changed here.
 */
export async function listConnectionJourneys(relationshipId: string) {
  return journeysFor(await readStore(),relationshipId);
}

function journeysFor(store: StoreFile, relationshipId: string) {
  return store.connectionJourneys.filter((item) => item.relationshipId === relationshipId)
    .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
}

export async function startConnectionJourney(
  relationshipId: string,
  subject: string,
  basisId: string,
  userLabel: string,
) {
  return mutateStore((store) => {
    const person = store.relationships.find((item) => item.id === relationshipId);
    if (!person) throw new Error("Relationship not found.");
    let sourceIds: string[] = [];
    if (basisId) {
      const verified = buildConnectionCandidates(person, userLabel)
        .find((item) => item.id === basisId);
      if (!verified) throw new Error("The proposed connection is no longer supported by saved evidence.");
      sourceIds = verified.evidence.map((item) => item.id);
      const existing = store.connectionJourneys.find(
        (item) => item.relationshipId === relationshipId && item.basisId === basisId,
      );
      if (existing) return existing;
    }
    const journey = makeConnectionJourney(relationshipId, subject, {
      basisId, basisSourceIds: sourceIds,
    });
    store.connectionJourneys.push(journey);
    return journey;
  });
}

/** Save a reviewed update containing several actually reported events in one atomic write. */
export async function saveConfirmedConnectionEvents(
  relationshipId: string,
  journeyId: string,
  inputs: ConfirmedConnectionEvent[],
  today: string,
  confirmationId: string,
) {
  if (!Array.isArray(inputs) || inputs.length < 1 || inputs.length > 5) {
    throw new Error("Choose one to five events to record.");
  }
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(confirmationId)) {
    throw new Error("Invalid review confirmation ID.");
  }
  return mutateStore((store) => {
    const index = store.connectionJourneys.findIndex(
      (item) => item.id === journeyId && item.relationshipId === relationshipId,
    );
    const recordIndex = store.relationships.findIndex((item) => item.id === relationshipId);
    if (index < 0 || recordIndex < 0) throw new Error("Connection or person not found.");

    const existing = store.connectionJourneys[index].events
      .filter((event) => event.confirmationId === confirmationId);
    if (existing.length) {
      // A retry after uncertain network feedback must not duplicate activity
      // or relationship facts. Refuse reusing an ID for different material.
      const same = existing.length === inputs.length && existing.every((event, i) =>
        event.kind === inputs[i]?.kind && event.happenedOn === inputs[i]?.happenedOn &&
        event.summary === inputs[i]?.summary.trim() &&
        event.outcome === inputs[i]?.outcome.trim());
      if (!same) throw new Error("This confirmation ID was already used for a different update.");
      return { journey: store.connectionJourneys[index], events: existing, duplicate: true };
    }

    // Build in memory before mutating the store. If a later event has an invalid
    // date/status, no partial events or relationship context can be written.
    let journey = store.connectionJourneys[index];
    const applied = [];
    for (const input of inputs) {
      if (!input || typeof input.summary !== "string" || typeof input.outcome !== "string" ||
          typeof input.happenedOn !== "string" || typeof input.kind !== "string" ||
          looksLikePastedConversation(input.summary) || looksLikePastedConversation(input.outcome)) {
        throw new Error("Use short original summaries, not pasted third-party conversations.");
      }
      const next = addConnectionEvent(journey, input, today);
      if (applied.length && next.event.happenedOn < applied[applied.length - 1].happenedOn) {
        throw new Error("Review event order: record the earliest action first.");
      }
      const tagged = { ...next.event, confirmationId };
      journey = { ...next.journey, events: [...next.journey.events.slice(0, -1), tagged] };
      applied.push(tagged);
    }

    let updated = store.relationships[recordIndex];
    for (const event of applied) {
      // Drafting and scheduling are not evidence of contact.
      if (!["sent", "reply_received", "interaction_occurred"].includes(event.kind)) continue;
      const lastInteractionAt = updated.lastInteractionAt && updated.lastInteractionAt > event.happenedOn
        ? updated.lastInteractionAt : event.happenedOn;
      updated = { ...updated, lastInteractionAt, updatedAt: event.recordedAt };

      // Only actually reported replies or completed interactions can teach
      // sourced person context. Preserve aspirations as stated, never upgraded.
      if ((event.kind === "reply_received" || event.kind === "interaction_occurred") && event.outcome) {
        const key = event.outcome.trim().toLowerCase().replace(/\s+/g, " ");
        const alreadyLearned = updated.durableFacts.some((fact) =>
          !fact.sourceIds.some(id => id.startsWith("granola:")) && fact.label === "Connection outcome" &&
          fact.value.trim().toLowerCase().replace(/\s+/g, " ") === key);
        if (!alreadyLearned) {
          const sourceId = "connection-event:" + event.id;
          updated = {
            ...updated,
            sources: [...updated.sources, {
              id: sourceId, source: "manual" as const,
              observedAt: event.happenedOn,
              label: "User-confirmed connection outcome (not externally verified)",
            }],
            durableFacts: [...updated.durableFacts, {
              id: randomUUID(), category: "Personal" as const, label: "Connection outcome",
              value: event.outcome, sourceIds: [sourceId],
              firstObservedAt: event.happenedOn, lastObservedAt: event.happenedOn,
            }],
          };
        }
      }
    }

    store.connectionJourneys[index] = journey;
    store.relationships[recordIndex] = updated;
    return { journey, events: applied, duplicate: false };
  });
}

export async function inspectGranolaImport(input:ImportIdentity,today:string) {
  return inspectImport(await readStore(),input,today);
}

export async function commitGranolaImport(input:ImportIdentity, source:RelationshipSource, extraction:InteractionExtraction,
    today:string, expectedRecordVersion:string, checkAuthorization:()=>void, verifyProvider:()=>Promise<unknown>, permission?:object) {
  const guard=()=>{
    if (pilotRequested() || (process.env.RA_DATASET_MODE==="personal" && !permission)) throw new GranolaError("Granola memory writes are disabled in this profile.");
    if (permission) checkWritePermission(permission,input,expectedRecordVersion,source.granola);
    checkAuthorization();
  };
  guard();
  return mutateStore(async store=>{
    guard();
    const receipt=source.granola;
    if (!receipt || receipt.scope!==input.scope || receipt.noteId!==input.noteId || receipt.version!==input.version ||
        receipt.relationshipId!==input.personId || receipt.digest!==input.digest || receipt.observations?.metadata!==input.metadata || source.observedAt!==input.day ||
        (receipt.correspondentReview==="owner-confirmed")!==(input.confirmedName!==undefined))
      throw new GranolaError("The source does not match the reviewed selection.");
    const result=inspectImport(store,input,today);
    if (result.kind==="saved") return {person:result.person,source:result.source};
    if (result.kind==="overlap") throw new GranolaError(result.label);
    if (relationshipMemoryVersion(result.person)!==expectedRecordVersion) throw new GranolaError("The relationship changed during interpretation. Review again.");
    await verifyProvider();
    guard();
    const person=retainGranolaObservations(result.person,source,extraction);
    store.relationships[store.relationships.indexOf(result.person)]=person;
    validateRecordCollections(store);
    return {person,source:person.sources.at(-1)!};
  },guard);
}

/** Preserve a pasted conversation's extracted evidence without storing its raw text.
 * The source ID and hash bind one browser save attempt to one immutable report.
 */
export async function saveInferredConversation(
  relationshipId: string, extraction: InteractionExtraction, source: RelationshipSource,
  requestId?: string, initialRecord?: RelationshipRecord, guard?: { expectedLabel:string; alternateName?:string; otherSpeakerDigests:string[]; overlapIds?:string },
) {
  validateSubmissionId(requestId);
  if (initialRecord && (!requestId || initialRecord.id !== requestId ||
      relationshipId !== initialRecord.id || source.id !== "pasted:" + requestId ||
      !source.submissionDigest)) throw new Error("Invalid new-person save request.");
  return mutateStore((store) => {
    checkSubmissionScope(store,requestId,"pasted",relationshipId);
    const index = store.relationships.findIndex((item) => item.id === relationshipId);
    if (index < 0) {
      if (!initialRecord) throw new Error("Relationship not found.");
      if (store.relationships.some((person) =>
          person.personLabel.trim().toLowerCase() === initialRecord.personLabel.trim().toLowerCase())) {
        throw new Error("A person with that name already exists. Select the existing relationship or distinguish the name.");
      }
      store.relationships.push(mergeInteractionIntoRelationship(initialRecord, extraction, source));
      return { relationshipId, duplicate: false as const, sourceId: source.id };
    }
    if (guard?.alternateName && store.relationships.some(p=>p.personLabel.toLowerCase()===guard.alternateName?.toLowerCase()))
      throw new Error("The participant match changed.");
    if (guard && store.relationships[index].sources.some(s=>s.submissionDigest && guard.otherSpeakerDigests.includes(s.submissionDigest)))
      throw new Error("The speaker assignment conflicts with the saved source.");
    if (guard && store.relationships[index].personLabel !== guard.expectedLabel) throw new Error("Person changed during extraction.");
    const existing = store.relationships[index].sources.find((item) => item.id === source.id);
    if (existing) {
      if (!requestId || !source.submissionDigest ||
          existing.submissionDigest !== source.submissionDigest) {
        throw new Error("This save request was already used for different text.");
      }
      return { relationshipId, duplicate: true as const, sourceId: existing.id };
    }
    if (initialRecord) throw new Error("This new-person save request conflicts with an existing relationship.");
    // A fresh browser request may still be an identical report. Only
    // deduplicate exact same-person/date/source/digest matches.
    const repeated=source.submissionDigest?store.relationships[index].sources.find(item=>
      item.id.startsWith("pasted:")&&item.source==="manual"&&
      item.observedAt===source.observedAt&&item.label===source.label&&
      item.submissionDigest===source.submissionDigest):undefined;
    if(repeated)return {relationshipId,duplicate:true as const,sourceId:repeated.id};
    if (guard?.overlapIds !== undefined &&
        overlapVersion(sameDayConversationSources(store.relationships[index],source.observedAt)) !== guard.overlapIds) {
      throw new Error("Same-day sources changed during interpretation. Review the overlap again.");
    }
    store.relationships[index] = mergeInteractionIntoRelationship(
      store.relationships[index], extraction, source,
    );
    return { relationshipId, duplicate: false as const, sourceId:source.id };
  });
}

/** Internal read-only check before paying for model extraction. Recheck the
 * latest dataset atomically when saving; this is not an authorization grant. */
export async function inspectPersonGmailMemory(input: Pick<PersonImportMemoryInput, "scope" | "candidate" | "expectedPersonLabel">) {
  const store = await readStore();
  const assessment = assessPersonImportMemory(store.relationships, store.captures, store.connectionJourneys, input);
  return assessment.kind === "ready"
    ? { kind: "ready" as const, personLabel: assessment.record.personLabel, day: assessment.day,
      candidates: commitmentCompletionCandidates(assessment.record, assessment.day)
        .map(({ token, loop, latestPromiseDay }) => ({ token, commitment: loop.commitment, owner: loop.owner, latestPromiseDay })) }
    : assessment;
}

/** Read the latest dataset once for a bounded batch preflight. */
export async function inspectPersonGmailBatch(scope: PersonImportMemoryInput["scope"], candidates: PersonImportMemoryInput["candidate"][], expectedPersonLabel?: string) {
  if (candidates.length > 20) throw new Error("Too many Gmail messages.");
  const store = await readStore();
  return candidates.map((candidate) => {
    const assessment = assessPersonImportMemory(store.relationships, store.captures, store.connectionJourneys, { scope, candidate, expectedPersonLabel });
    return assessment.kind === "ready"
      ? { candidate, kind: "ready" as const, personLabel: assessment.record.personLabel }
      : { candidate, ...assessment };
  });
}

/**
 * Internal, atomic persistence step for a previously authorized and analyzed
 * exact Gmail message. Not a server action. No provider or model calls here;
 * the future caller must enforce personal-profile and scoped consent first.
 */
export async function savePersonGmailMemory(input: PersonImportMemoryInput, check?:()=>void) {
  return mutateStore((store) => {
    check?.();
    const result = applyPersonImportMemory(store.relationships, store.captures,
      store.connectionJourneys, input);
    if (result.kind === "saved") {
      const index = store.relationships.findIndex((item) => item.id === result.record.id);
      store.relationships[index] = result.record;
      return { kind: "saved" as const, relationshipId: result.record.id,
        deferredFactCount: result.deferredFactCount };
    }
    return result;
  },check);
}

/** An explicitly reviewed fictional selection commits together. Recheck the
 * exact person revision and all mailbox grants at the final write boundary. */
export async function saveReviewedMailBatch(id:string, revision:string, inputs:(PersonImportMemoryInput & {corrections?:{original:string;wording:string}[]})[], check:()=>void,ownerNote="") {
  if (!inputs.length || inputs.length > 5) throw Error("Review up to five selected messages.");
  return mutateStore(store => {
    check();
    const index = store.relationships.findIndex(person => person.id === id);
    if (index < 0 || relationshipMemoryVersion(store.relationships[index]) !== revision) throw Error("The person changed. Review again.");
    for (const input of inputs) {
      if (input.scope.personId !== id) throw Error("The selected person changed.");
      const result = applyPersonImportMemory(store.relationships, store.captures, store.connectionJourneys, input);
      if (result.kind !== "saved") throw Error("The selected evidence changed.");
      if (input.corrections?.length) {
        const receipt=result.record.sources.find(s=>s.gmailImport?.providerKey===input.candidate.providerKey)?.gmailImport;
        if (!receipt) throw Error("The selected source changed.");
        receipt.reviewedCorrections=input.corrections.map(({original,wording})=>{
          if (!authoredNoteEligible(wording)) throw Error("Enter your own corrected wording.");
          const note=newCaptureEvent(wording,id);
          store.captures.push(note);
          return {original,noteId:note.id};
        });
      }
      store.relationships[index] = result.record;
    }
    if (ownerNote) {
      if (!authoredNoteEligible(ownerNote) || ownerNote.length>500) throw Error("Enter your own brief note.");
      store.captures.push(newCaptureEvent(ownerNote,id));
    }
    return inputs.length;
  },check);
}

/** Atomic, explicitly confirmed source removal; no Gmail or model request. */
export async function removePersonGmailSources(relationshipId: string, sourceIds: string[], reviewVersion: string) {
  return mutateStore((store) => {
    const index = store.relationships.findIndex((person) => person.id === relationshipId);
    if (index < 0) throw new Error("Relationship unavailable.");
    const result = planGmailMemoryRemoval(store.relationships[index], store.captures, store.connectionJourneys, sourceIds, reviewVersion);
    // The importer never shares a source across people. Refuse a malformed or
    // later cross-person reference rather than silently leave or delete it.
    const selected = new Set(sourceIds);
    const crossPersonReference = store.relationships.some((person, i) => {
      if (i === index) return false;
      return person.sources.some((source) => selected.has(source.id)) ||
        person.durableFacts.some((fact) => fact.sourceIds.some((id) => selected.has(id)));
    });
    if (crossPersonReference) {
      throw new Error("A selected source has another relationship reference.");
    }
    store.relationships[index] = result.record;
    store.connectionJourneys = result.journeys;
    return { removedMessages: result.removedMessages, removedFacts: result.removedFacts, preservedFacts: result.preservedFacts };
  });
}

/** Existing single-event callers retain their old result shape and behavior. */
export async function saveConfirmedConnectionEvent(
  relationshipId: string,
  journeyId: string,
  input: ConfirmedConnectionEvent,
  today: string,
) {
  const result = await saveConfirmedConnectionEvents(
    relationshipId, journeyId, [input], today, randomUUID(),
  );
  return { journey: result.journey, event: result.events[0] };
}


/** Atomic, source-preserving correction, never a read-then-blind-overwrite. */
export async function correctSavedActionableMemory(
  relationshipId: string,
  target: ActionableMemoryTarget,
  decision: ActionableMemoryDisposition,
  replacement: { text?: string; context?: string } = {},
) {
  return mutateStore((store) => {
    const index = store.relationships.findIndex((record) => record.id === relationshipId);
    if (index < 0) throw new Error("Relationship not found.");
    const updated = correctActionableMemory(store.relationships[index], target, decision, replacement);
    store.relationships[index] = updated;
    return updated;
  });
}

/** A cadence preference is separate from identity and memory; mutate atomically. */
export async function saveRelationshipCadence(relationshipId: string, days: number | undefined) {
  return mutateStore((store) => {
    const index = store.relationships.findIndex((record) => record.id === relationshipId);
    if (index < 0) throw new Error("Relationship not found.");
    const updated = applyCadencePreference(store.relationships[index], days);
    store.relationships[index] = updated;
    return updated;
  });
}

/** Declining a suggestion is not the same as denying its underlying memory. */
export async function dismissSavedConnectionSuggestion(relationshipId: string, basisId: string, userLabel: string) {
  return mutateStore((store) => {
    const index = store.relationships.findIndex((record) => record.id === relationshipId);
    if (index < 0) throw new Error("Relationship not found.");
    const person = store.relationships[index];
    if (basisId.startsWith("cadence:")) {
      const updated = dismissCadenceCycle(person, basisId, relationshipToday());
      store.relationships[index] = updated;
      return updated;
    }
    const candidate = buildConnectionCandidates(person, userLabel)
      .find((item) => item.id === basisId);
    if (!candidate) throw new Error("The suggestion is no longer available.");
    const updated = dismissConnectionCandidate(person, candidate);
    store.relationships[index] = updated;
    return updated;
  });
}


/** Revalidate the exact presented attention basis inside the serialized mutation. */
export async function respondToSavedHomeOpportunity(relationshipId: string, token: string, decision: HomeFeedbackDecision, userLabel: string) {
  return mutateStore((store) => {
    const index = store.relationships.findIndex((record) => record.id === relationshipId);
    if (index < 0) throw new Error("This attention item is no longer available.");
    const before = store.relationships[index];
    const today = relationshipToday();
    const events = store.roleAcceptances ?? [];
    const role = roleOpportunities(events,[before],today).find(item => homeOpportunityToken(before,item) === token);
    if (role) {
      if (decision !== "dismiss") throw new Error("A role suggestion only supports dismissal.");
      const match = events.find(event => event.id === role.basisId)!.matches.find(match => match.personId === before.id)!;
      match.dismissal = randomBytes(32).toString("hex");
      return {record:before,receipt:{kind:role.kind,token,version:match.dismissal}};
    }
    if (!selectHomeOpportunities([before],userLabel,3,today,events).some(item => homeOpportunityToken(before,item) === token))
      throw new Error("This attention item changed.");
    const updated = applyHomeOpportunityFeedback(before, token, decision, userLabel, today);
    const receipt = decision === "dismiss" ? homeDismissalReceipt(before,updated,token,userLabel,today) : null;
    store.relationships[index] = updated;
    return {record:updated,receipt};
  });
}

/** Follow-up feedback only on the exact neutral dismissal just saved. */
export async function followUpSavedHomeDismissal(relationshipId:string,receipt:HomeDismissalReceipt,
  followup:HomeDismissalFollowup,userLabel:string) {
  return mutateStore(store=>{
    const index=store.relationships.findIndex(record=>record.id===relationshipId);
    if(index<0) throw new Error("This dismissal has changed.");
    const person = store.relationships[index];
    if (receipt.kind === "role-update" && followup === "undo") {
      const events = store.roleAcceptances ?? [];
      const opportunity = roleOpportunities(events,[person],relationshipToday(),true)
        .find(item => homeOpportunityToken(person,item) === receipt.token);
      const match = events.find(event => event.id === opportunity?.basisId)?.matches.find(match => match.personId === person.id);
      if (match && match.dismissal === receipt.version) {
        delete match.dismissal;
        return person;
      }
    }
    const updated=applyHomeDismissalFollowup(store.relationships[index],receipt,followup,userLabel,relationshipToday());
    store.relationships[index]=updated;
    return updated;
  });
}

/** Explicit selected-person contact assertion; atomic and independent of inferred memory. */
export async function saveContactAssertion(relationshipId:string,text:string,requestId:string,expectedPersonLabel:string,expectedMemoryVersion?:string) {
  validateSubmissionId(requestId);
  return mutateStore(store=>{
    checkSubmissionScope(store,requestId,"contact-assertion",relationshipId);
    const index=store.relationships.findIndex(person=>person.id===relationshipId);
    if(index<0||store.relationships[index].personLabel!==expectedPersonLabel)throw new ContactAssertionChangedError("Relationship changed.");
    const prior=priorContactAssertionReceipt(store.relationships,{text,submissionId:requestId,contextRelationshipId:relationshipId});
    if(prior.kind==="conflict")throw new Error("This save request belongs to different material.");
    if(prior.kind==="none"){
      if (expectedMemoryVersion !== undefined && relationshipMemoryVersion(store.relationships[index]) !== expectedMemoryVersion) {
        throw new ContactAssertionChangedError("Relationship changed.");
      }
      const parsed=parseContactAssertions(text,expectedPersonLabel);
      if(parsed.kind==="assertions"){
        const addresses=parsed.assertions.filter(item=>item.field==="Email").map(item=>item.value);
        if(addresses.length&&hasPersonImportAddressConflict(store.relationships,relationshipId,addresses))
          throw new ContactAssertionEmailConflictError();
      }
    }
    const result=applyContactAssertion(store.relationships[index],text,requestId);
    store.relationships[index]=result.record;
    return {relationshipId,duplicate:result.duplicate};
  });
}


/** Standalone confirmed identity. Recheck names inside the same JSON lock or
 * Supabase revision transaction; opening a profile never implies contact. */
export async function addNamedPerson(label: string, requestId: string) {
  validateSubmissionId(requestId);
  return mutateStore(store => {
    checkSubmissionScope(store,requestId,"profile",requestId);
    const prior = store.relationships.find(person => person.id === requestId);
    if (prior) {
      if (prior.personLabel === label && prior.sources.some(source => source.id === "profile:"+requestId)) return prior.id;
      throw new Error("This entry already belongs to a different record.");
    }
    if (store.relationships.some(person => person.personLabel.toLowerCase() === label.toLowerCase())) throw new Error("Name already recorded.");
    const person = createManualRelationshipRecord(label);
    person.id = requestId;
    person.personLabelAuthority = "user-confirmed";
    person.sources = [{id:"profile:"+requestId,source:"manual",observedAt:captureLocalDay(person.createdAt),label:"Name supplied by you"}];
    store.relationships.push(person);
    return person.id;
  });
}

/** Record an explicit event once. Match only the eligible intentions present
 * in this transaction. A retry cannot add people or undo a later retraction. */
export async function saveRoleUpdate(personId: string | undefined, expectedLabel: string | undefined, requestId: string, today: string) {
  validateSubmissionId(requestId);
  if (!validDay(today)) throw new Error("Invalid role update date.");
  return mutateStore(store => {
    checkSubmissionScope(store,requestId,"role-update",personId);
    if (personId && !store.relationships.some(person => person.id === personId && person.personLabel === expectedLabel))
      throw new Error("The selected person changed.");
    // A lost response from an older release can still have a scoped receipt.
    const legacy = personId && store.relationships.find(person => person.id === personId)?.sources.find(source => source.id === "role-update:"+requestId);
    if (legacy) return {id:legacy.id,href:"/relationships/"+encodeURIComponent(personId!)+"?evidence="+encodeURIComponent(legacy.id)+"#saved-evidence",count:0,names:[]};
    const receipt = (event:RoleAcceptance) => {
      const matches = roleOpportunities([event],store.relationships,today)
        .filter(item => !personId || item.relationshipId === personId);
      return {id:event.id,href:roleEventHref(event.id), count:matches.length, names:matches.slice(0,3).map(item => item.personLabel)};
    };
    const events = store.roleAcceptances ??= [];
    const prior = events.find(event => event.requests.some(request => request.id === requestId));
    if (prior) {
      if (prior.retracted) throw new Error("This update was retracted.");
      return receipt(prior);
    }
    const event: RoleAcceptance = events.find(item => item.day === today && !item.retracted) ??
      {id:requestId, day:today, matches:[], requests:[]};
    const scope = personId ?? "home";
    const alreadyMatched = event.requests.some(request => request.scope === scope || request.scope === "home");
    if (!alreadyMatched) {
      for (const person of store.relationships) {
        if (personId && person.id !== personId || event.matches.some(match => match.personId === person.id)) continue;
        const basis = earlierRoleIntention(person,today);
        if (basis) event.matches.push({personId:person.id,sourceId:basis.id});
      }
    }
    event.requests.push({id:requestId,scope});
    if (!events.includes(event)) events.push(event);
    return receipt(event);
  });
}

export async function listRoleUpdates() {
  return (await readStore()).roleAcceptances?.filter(event => !event.retracted) ?? [];
}

export async function retractRoleUpdate(id: string) {
  return mutateStore(store => {
    const event = store.roleAcceptances?.find(item => item.id === id);
    if (!event) throw new Error("This update is unavailable.");
    event.retracted = true;
    event.matches = [];
  });
}

export async function homeAttention(userLabel: string, forRender = false) {
  const store = forRender ? await readRenderStore() : await readStore();
  const today = relationshipToday();
  const ordinary = selectHomeOpportunities(store.relationships,userLabel,3,today,store.roleAcceptances);
  const plan = connectedPreview() ? selectHomePlanConnections(store.moments,store.relationships,today).item : null;
  return {people:store.relationships, opportunities:plan ? [plan,...ordinary.filter(i=>i.relationshipId!==plan.relationshipId)].slice(0,3) : ordinary};
}

const calendarGrantTag=(id:string)=>"calendar-grant:"+id;
export async function currentCalendarGrant() {
  if (!connectedPreview()) return null;
  return (await readStore()).calendarPreparation??null;
}
export async function startCalendarGrant(binding:CalendarBinding,check:()=>void) {
  requireConnectedPreview();
  return mutateStore(store=>{
    check();
    if (store.calendarPreparation) throw Error("A calendar is already connected.");
    const grant:PreparationGrant={...binding,purpose:"upcoming-preparation-v1",id:randomUUID(),createdAt:new Date().toISOString(),revision:0,refreshedAt:null,coverage:null,excluded:[]};
    store.calendarPreparation=grant;
    return grant;
  },check);
}
function currentGrant(store:StoreFile,id:string,revision:number) {
  const grant=store.calendarPreparation;
  if (!grant || grant.id!==id || grant.revision!==revision) throw Error("The calendar connection changed. Reopen settings.");
  return grant;
}
export async function replaceCalendarCoverage(id:string,revision:number,review:CalendarReview) {
  requireConnectedPreview();
  return mutateStore(store=>{
    const grant=currentGrant(store,id,revision);
    if(review.binding.account!==grant.account || review.binding.calendar!==grant.calendar || review.rows.length>20) throw Error("Calendar selection changed.");
    const tag=calendarGrantTag(id), old=new Map(store.moments.filter(m=>m.submissionDigest===tag).map(m=>[m.selectedEvent!.key,m]));
    store.moments=store.moments.filter(m=>m.submissionDigest!==tag);
    const occupied=new Set(store.moments.flatMap(m=>m.selectedEvent?[m.selectedEvent.key]:[]));
    if(review.coverage==="complete") for(const row of review.rows) {
      if (row.account!==grant.account || row.calendar!==grant.calendar || occupied.has(row.key) || grant.excluded.includes(row.key) ||
          Date.parse(row.start)<=Date.now() || !calendarIdentityCurrent(row,store.relationships,relationshipToday())) continue;
      const moment=old.get(row.key)??createPersonalMoment({description:row.title,submissionDigest:tag});
      moment.selectedEvent={...row};
      moment.description=row.title;
      store.moments.push(moment);
      occupied.add(row.key);
    }
    grant.revision++;
    grant.refreshedAt=new Date().toISOString();
    grant.coverage=review.coverage;
  });
}
export async function endCalendarGrant(id:string,revision:number) {
  requireConnectedPreview();
  return mutateStore(store=>{
    currentGrant(store,id,revision);
    store.moments=store.moments.filter(m=>m.submissionDigest!==calendarGrantTag(id));
    delete store.calendarPreparation;
  });
}

export async function reconcileCalendarReview(review:CalendarReview, check:()=>void) {
  requireConnectedPreview();
  return mutateStore(store=>{
    check();
    if (store.calendarPreparation) throw Error("Use the connected calendar's refresh.");
    for(const moment of store.moments) {
      const saved=moment.selectedEvent;
      if (!saved || saved.account!==review.binding.account || saved.calendar!==review.binding.calendar) continue;
      const row=review.rows.find(r=>r.key===saved.key);
      // Retain a minimized receipt, but require explicit re-selection after a
      // change, cancellation or incomplete refresh. Never convert it to history.
      if (!row || row.personId!==saved.personId || row.title!==saved.title || row.start!==saved.start ||
          row.zone!==saved.zone || row.addressHash!==saved.addressHash || row.eventId!==saved.eventId ||
          review.coverage!=="complete") saved.needsRefresh=true;
    }
  },check);
}

export async function retainCalendarSelection(row:SelectedEvent,check:()=>void) {
  requireConnectedPreview();
  return mutateStore(store=>{
    check();
    if (store.calendarPreparation) throw Error("Use the connected calendar's refresh.");
    if (Date.parse(row.start)<=Date.now() || !calendarIdentityCurrent(row,store.relationships,relationshipToday())) throw Error("The selected meeting or person changed.");
    const prior=store.moments.find(m=>m.selectedEvent?.key===row.key);
    if (prior?.selectedEvent && (prior.selectedEvent.calendar!==row.calendar || prior.selectedEvent.account!==row.account))
      throw Error("Already reviewed on a different calendar. Remove that receipt before switching.");
    const moment=prior??createPersonalMoment({description:row.title});
    moment.description=row.title;
    moment.selectedEvent={...row};
    if (!prior) store.moments.push(moment);
    return moment.id;
  },check);
}

export async function removeCalendarSelections(id?:string) {
  requireConnectedPreview();
  await mutateStore(store=>{
    const grant=store.calendarPreparation;
    if(grant && !id) throw Error("Disconnect through the current grant.");
    const row=store.moments.find(m=>m.id===id);
    if(grant && row?.selectedEvent && row.submissionDigest===calendarGrantTag(grant.id)) {
      if(grant.excluded.length>=100) throw Error("Disconnect the calendar to clear all meetings.");
      grant.excluded.push(row.selectedEvent.key);
      grant.revision++;
    }
    store.moments=store.moments.filter(m=>!m.selectedEvent || (id!==undefined && m.id!==id));
  });
}

function reviewedMeetings(store:StoreFile,personId?:string) {
  return store.moments.flatMap(moment=>{
    const event=moment.selectedEvent;
    if (moment.submissionDigest?.startsWith("calendar-grant:") && (!store.calendarPreparation ||
        moment.submissionDigest!==calendarGrantTag(store.calendarPreparation.id) || !freshCalendarCoverage(store.calendarPreparation))) return [];
    if (!event || event.needsRefresh || (personId && event.personId!==personId) || Date.parse(event.start)<=Date.now() ||
        !calendarIdentityCurrent(event,store.relationships,relationshipToday())) return [];
    const checkedAt=moment.submissionDigest?.startsWith("calendar-grant:") ? store.calendarPreparation!.refreshedAt : null;
    return [{event,id:moment.id,checkedAt:checkedAt??moment.createdAt,personLabel:store.relationships.find(p=>p.id===event.personId)!.personLabel}];
  }).sort((a,b)=>a.event.start.localeCompare(b.event.start));
}

function calendarParagraph(meeting:ReturnType<typeof reviewedMeetings>[number]):PreparationParagraph {
  const {event,id,personLabel}=meeting, observedAt=captureLocalDay(meeting.checkedAt);
  return {meetingWhen:calendarWhen(event),text:"You’re scheduled to meet "+personLabel+" for "+event.title+" on "+calendarWhen(event)+".",
    evidence:[{id,label:"Reviewed calendar entry",value:event.title,status:calendarWhen(event),observedAt,relationshipId:event.personId,
      sources:[{id,source:"calendar",observedAt,label:event.calendar+" calendar",href:"/moments#moment-"+id}]}]};
}

export async function calendarHomeView() {
  if (!connectedPreview()) return {grant:null,meetings:[],expired:false};
  const store=await readRenderStore();
  const grant=store.calendarPreparation??null;
  const expired=!!grant?.refreshedAt && Date.now()-Date.parse(grant.refreshedAt)>=86400000;
  const cues=new Map<string,PreparationParagraph|undefined>();
  const meetings=reviewedMeetings(store).slice(0,3).map(meeting=>{
    const id=meeting.event.personId;
    if(!cues.has(id)) {
      const person=store.relationships.find(p=>p.id===id)!;
      const captures=capturesFor(store,id);
      const brief=person.sources.length<=128 && person.durableFacts.length<=128 && captures.length<=64 ?
        prepareConversation(localCaptureEvidence(person,captures),captures,relationshipToday()) : undefined;
      cues.set(id,brief?.paragraphs.find(p=>p.evidence[0]?.id==="last" && p.text.length<=165));
    }
    return {...meeting,calendarEvidence:calendarParagraph(meeting).evidence,cue:cues.get(id)};
  });
  return {grant,meetings,expired};
}
export async function upcomingCalendarMeeting(personId?:string) {
  if (!connectedPreview()) return null;
  return reviewedMeetings(await readRenderStore(),personId)[0]??null;
}

export async function privatePreparationContext(personId:string,meetingId?:string):Promise<PreparationParagraph[]> {
  if (!connectedPreview()) return [];
  const store=await readRenderStore(), person=store.relationships.find(p=>p.id===personId);
  if (!person) return [];
  const paragraphs:PreparationParagraph[]=[];
  const meetings=reviewedMeetings(store,personId);
  const meeting=meetingId===undefined?meetings[0]:meetings.find(m=>m.id===meetingId);
  if(meeting) paragraphs.push(calendarParagraph(meeting));
  const item=selectHomePlanConnections(store.moments,store.relationships,relationshipToday()).item;
  const match=item?.people?.find(p=>p.id===personId);
  if (item && match) {
    const factId=new URL(match.href,"http://localhost").searchParams.get("claim");
    const fact=person.durableFacts.find(f=>"fact:"+f.id===factId);
    const sourceId=new URL(match.href,"http://localhost").searchParams.get("evidence");
    const source=person.sources.find(s=>s.id===sourceId);
    const evidence=source && fact ? [item.evidence[0],{id:source.id,label:source.label,observedAt:match.day,href:match.href}] : [];
    paragraphs.push({text:item.people!.length>1 ? item.context+". "+match.value+"." : item.topic+". "+item.context,evidence:evidence.flatMap(s=>{
      const plan=store.moments.find(m=>m.id===s.id);
      const source=person.sources.find(row=>row.id===s.id);
      const claimId=s.href && new URL(s.href,"http://localhost").searchParams.get("claim");
      const fact=person.durableFacts.find(f=>"fact:"+f.id===claimId && f.sourceIds.includes(s.id));
      if(!plan && (!source || !fact)) return [];
      return [{id:s.id,label:plan?"your upcoming plan":"relevant experience",value:plan?.description??fact!.value,
        observedAt:s.observedAt,relationshipId:personId,sources:[{...s,label:plan?"Your plan":source!.label,source:source?.source??"manual"}]}];
    })});
  }
  return paragraphs;
}

export async function declineIntroduction(a:SourceChoice,b:SourceChoice,basis:string,check:()=>void) {
  requireConnectedPreview();
  return mutateStore(store=>{
    check();
    const current=possibleIntroduction(store.relationships,a,b,relationshipToday());
    if(!current || current.basis!==basis) throw Error("The selected evidence changed.");
    const first=current.sides[0], person=store.relationships.find(p=>p.id===first.personId)!;
    (person.dismissedConnectionSubjects??=[]).push({kind:"opportunity",description:basis,sourceIds:[first.sourceId],dismissedAt:new Date().toISOString()});
  },check);
}
export async function reconsiderHomePlan(id:string,basis:string,decision:PlanDecision) {
  requireConnectedPreview();
  await mutateStore(store=>{
    const plan=store.moments.find(m=>m.id===id)?.homePlan;
    if (!plan?.feedback || plan.feedback.basis!==basis || plan.feedback.decision!==decision) throw Error("This decision changed.");
    delete plan.feedback;
  });
}

function activateHomePlan(store:StoreFile,moment:PersonalMoment,day:string) {
  for(const prior of store.moments) delete prior.homePlan;
  moment.homePlan={day};
}

export function savedPlanBinding(moment:PersonalMoment) {
  return createHash("sha256").update(JSON.stringify([moment.id,moment.createdAt,moment.requestId,moment.description,moment.reflection,moment.url,moment.consideration])).digest("hex");
}

export async function activateSavedPlan(id:string,binding:string,day:string,consumePermission:()=>void) {
  requireConnectedPreview();
  if(!eligiblePlanDay(day,relationshipToday())) throw Error("Choose a date in the next 14 days.");
  await mutateStore(store=>{
    const moment=store.moments.find(m=>m.id===id);
    if(!moment || moment.homePlan || moment.selectedEvent || moment.submissionDigest || moment.consideration!=="private" || savedPlanBinding(moment)!==binding) throw Error("This saved moment changed.");
    activateHomePlan(store,moment,day);
  },()=>{
    if(!eligiblePlanDay(day,relationshipToday())) throw Error("Choose a date in the next 14 days.");
    consumePermission();
  });
}

export async function saveHomePlan(requestId:string, description:string, day:string) {
  requireConnectedPreview();
  validateSubmissionId(requestId);
  if (!requestId || !eligiblePlanDay(day,relationshipToday()) || description.length>140) throw Error("Choose a short plan within the next 14 days.");
  const moment=createPersonalMoment({description,requestId,submissionDigest:"home-plan:"+day});
  return mutateStore(store=>{
    checkSubmissionScope(store,requestId,"moment");
    const prior=store.moments.find(m=>m.requestId===requestId);
    if (prior) {
      if (!matchesSubmittedDescription(prior, moment.description) || prior.submissionDigest!==moment.submissionDigest) throw Error("Plan selection changed.");
      return prior.id;
    }
    activateHomePlan(store,moment,day);
    store.moments.push(moment);
    return moment.id;
  });
}

export async function retireHomePlan(id:string, day:string) {
  requireConnectedPreview();
  await mutateStore(store=>{
    const moment=store.moments.find(m=>m.id===id);
    if (moment?.homePlan?.day!==day || !moment?.homePlan) throw Error("The plan changed.");
    delete moment.homePlan;
  });
}

export async function recordPlanDecision(token:string, decision:PlanDecision) {
  requireConnectedPreview();
  if (!["not-relevant","incorrect","acted","later"].includes(decision)) throw Error("Unknown response.");
  await mutateStore(store=>{
    const today=relationshipToday();
    const current=selectHomePlanConnections(store.moments,store.relationships,today).item;
    const person=store.relationships.find(p=>p.id===current?.relationshipId);
    if (!person || !current || homeOpportunityToken(person,current)!==token) throw Error("The supporting evidence changed.");
    const plan=store.moments.find(m=>m.id===current.id)!.homePlan!;
    plan.feedback={basis:current.basisId,decision,day:today};
  });
}

/** Compare the displayed observation before changing it, including on CAS
 * retries. Removing the observation also removes its use in projections. */
export async function correctOwnerObservation(personId:string, sourceId:string, original:OwnerObservation, statement:string) {
  const replacement = statement.trim() ? ownerObservation(statement) : null;
  if (statement.trim() && !replacement) throw new Error("Use a short first-person statement for the correction.");
  return mutateStore(store => {
    const person = store.relationships.find(p=>p.id===personId);
    const source = person?.sources.find(s=>s.id===sourceId);
    const items = source?.ownerObservations;
    const index = items?.findIndex(item=>item.kind===original.kind && item.value===original.value && item.correctedAt===original.correctedAt) ?? -1;
    if (!person || !source || !items || index<0) throw new Error("That observation changed. Refresh Moments.");
    source.ownerObservations = items.filter((_,i)=>i!==index);
    if (replacement && !source.ownerObservations.some(item=>item.kind===replacement.kind && item.value===replacement.value))
      source.ownerObservations.push({...replacement,correctedAt:new Date().toISOString()});
    delete source.roleUpdateBasis;
    person.updatedAt = new Date().toISOString();
  });
}

export async function saveHowWeMet(id:string, label:string, requestId:string, place:string) {
  validateSubmissionId(requestId);
  return mutateStore(store => {
    checkSubmissionScope(store,requestId,"introduction",id);
    const person = store.relationships.find(p=>p.id===id && p.personLabel===label);
    if (!person) throw new Error("The person changed.");
    const sourceId = "introduction:"+requestId;
    const previous = person.durableFacts.find(f=>f.sourceIds.includes(sourceId));
    if (previous && previous.value!==place) throw new Error("This entry has changed.");
    if (!previous) {
      const now = new Date().toISOString();
      const day = captureLocalDay(now);
      person.sources.push({id:sourceId,source:"manual",observedAt:day,label:"Your account of how you met"});
      person.durableFacts.push({id:randomUUID(),category:"Other",label:"How we met",value:place,sourceIds:[sourceId],firstObservedAt:day,lastObservedAt:day});
      person.updatedAt = now;
    }
    return sourceId;
  });
}

export async function confirmHouseholdRole(personId:string, personLabel:string, review:HouseholdReview, requestId:string) {
  validateSubmissionId(requestId);
  return mutateStore(store => {
    checkSubmissionScope(store,requestId,"household",personId);
    const record = store.relationships.find(p => p.id===personId && p.personLabel===personLabel);
    if (!record) throw new Error("The selected person changed.");
    const now = new Date().toISOString();
    const today = captureLocalDay(now);
    const sourceId = "household:"+requestId;
    const previous = record.durableFacts.find(f => f.sourceIds.includes(sourceId));
    if (previous) {
      if (previous.value!==review.name || previous.label.toLowerCase()!==review.role) throw new Error("This confirmation changed.");
      return sourceId;
    }
    const checked = householdProposal(record,review.name+" is their "+review.role,today);
    if (!checked || checked.factId!==review.factId || checked.name!==review.name || checked.priorSource!==review.priorSource ||
        checked.role!==review.role) throw new Error("The household detail changed. Review it again.");
    const existing = record.durableFacts.find(f=>f.sourceIds.includes(checked.priorSource));
    if (existing?.label.toLowerCase()===checked.role) return checked.priorSource;
    record.sources.push({id:sourceId,source:"manual",label:"Household relationship confirmed by you",observedAt:today});
    record.durableFacts.push({id:randomUUID(),category:"Family",label:checked.role[0].toUpperCase()+checked.role.slice(1),
      value:checked.name,firstObservedAt:today,lastObservedAt:today,sourceIds:[sourceId]});
    record.updatedAt=now;
    return sourceId;
  });
}

export async function updateConversationReference(id:string, sourceId:string, expected:string, next:string) {
  if (typeof next !== "string" || (next && !validSourceReference(next))) return false;
  return mutateStore(store => {
    const person = store.relationships.find(p=>p.id===id);
    const source = person?.sources.find(s=>s.id===sourceId && (s.source==="transcript" || (s.source==="manual" && s.id.startsWith("pasted:"))));
    if (!person || !source || source.granola) return false;
    if ((source.referenceUrl ?? "")===next) return true;
    if ((source.referenceUrl ?? "")!==expected) return false;
    if (next) source.referenceUrl=next;
    else delete source.referenceUrl;
    person.updatedAt=new Date().toISOString();
    return true;
  });
}

export async function reviewGranolaRemoval(personId:string, sourceId:string) {
  const {version,review,scope}=planGranolaRemoval(await readStore(),personId,sourceId);
  return {version,review,scope};
}

export async function removeGranolaSource(personId:string, sourceId:string, version:string, authorize:()=>void) {
  function checkMode() {
    if (pilotRequested()) throw new GranolaError("Local removal is unavailable in the read-only pilot.");
  }
  const guard=()=>{checkMode();authorize();};
  checkMode();
  return mutateStore(store=>{
    guard();
    const removal=planGranolaRemoval(store,personId,sourceId);
    if (removal.version!==version) throw new GranolaError("The relationship or its evidence changed. Review removal again.");
    validateRecordCollections(removal.result);
    guard();
    Object.assign(store,removal.result);
  },guard);
}

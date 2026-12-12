import { promiseActionKey, promiseActor } from "./commitment-evidence";
import { createHash, randomUUID } from "node:crypto";
import { validPastDate } from "./connection-journey";
import { captureLocalDay } from "./capture-calendar";
import { locationMeaning } from "./location-meaning";
import { isConditionalIntention, isRoutineCourtesy, workContactField } from "./contact-normalization";
import type {
  RelationshipContextValue,
  RelationshipInference,
  RelationshipRoleValue,
} from "./inference-benchmark";

export type ContactFieldAssertion = {
  field: "Title" | "Company" | "Location" | "LinkedIn" | "Email";
  value: string;
  confirmedAt: string;
};

export type RelationshipSource = {
  pastedObservations?: { limited?: true; topics: {topic:string;state:string}[]; facts: Pick<DurableRelationshipFact,"category"|"label"|"value">[] };
  messageExchange?: { localTime:[string,string] | null; topics:{topic:string;state:string}[] };
  granola?: import("./granola/types").GranolaReceipt;
  id: string;
  source: "gmail" | "transcript" | "manual" | "capture";
  observedAt: string;
  label: string;
  // Hash of unsaved pasted transcript + dated/source metadata, solely for retry identity.
  submissionDigest?: string;
  /** Deliberately supplied private link. Never fetch or send for interpretation. */
  referenceUrl?: string;
  roleUpdateBasis?: string;
  roleUpdateDismissed?: true;
  ownerObservations?: import("./meeting-observations").OwnerObservation[];
  /** The source supplied month/day but omitted the year. */
  assumedMeetingYear?: true;
  /** The supplied event date conflicts with, or cannot verify, the source header. */
  uncertainInteractionDate?: true;
  /** A transcript without reliable turn attribution cannot change commitments. */
  speakerAttribution?: "uncertain";
  /** Independent owner-authored field confirmation, not an interaction. */
  contactAssertion?: ContactFieldAssertion;
  /** A single atomic explicit update may confirm several different fields. */
  contactAssertions?: ContactFieldAssertion[];
  /** Only consented, body-backed, person-scoped imports use this provenance.
   * observedAt above is the user's local calendar day, not the import date. */
  gmailImport?: {
    providerKey: string;
    mailboxAddress: string;
    messageId: string;
    threadId: string;
    observedInstant: string;
    importedAt: string;
    direction: "sent" | "received";
    contactAddress: string;
    // Structured conflicting observations, NOT current facts or raw email.
    reviewedCorrections?: {original:string; noteId:string}[];
    deferredFacts: Array<Pick<DurableRelationshipFact, "category" | "label" | "value">>;
  };
};

export type RelationshipIdentity = {
  id: string;
  kind: "email";
  value: string;
  source: "gmail" | "capture";
  label: string;
  confirmed: boolean;
  sourceIds: string[];
};

export type DiscoveredRelationshipSeed = {
  personLabel: string;
  identity: {
    kind: "email";
    value: string;
    source: "gmail";
    label: string;
  };
  lastObservedAt: string | null;
  uncertainty: string;
  evidenceSummary: string[];
};

export type DurableRelationshipFact = {
  id: string;
  category: "Family" | "Location" | "Interest" | "Work" | "Personal" | "Other";
  label: string;
  value: string;
  sourceIds: string[];
  firstObservedAt: string;
  lastObservedAt: string;
};

export type ActiveRelationshipThread = {
  id: string;
  topic: string;
  state: string;
  whyItMatters: string;
  nextChangeSignal: string;
  sourceIds: string[];
  lastObservedAt: string;
};

export type StewardshipOpportunity = {
  id: string;
  reason: string;
  trigger: string;
  sourceIds: string[];
  observedAt: string;
  // A user correction outranks later inference from older sources.
  userConfirmed?: true;
};

export type ActionableMemoryDisposition = "Done" | "Not relevant" | "Incorrect" | "Edit";
export type ActionableMemoryKind = "open-loop" | "opportunity";
export type ActionableMemoryFeedback = {
  kind: ActionableMemoryKind;
  key: string;
  disposition: ActionableMemoryDisposition | "Outcome unknown after source removal";
  originalText: string;
  originalContext: string;
  sourceIds: string[];
  decidedAt: string;
  replacement?: { text: string; context: string };
  /** A Home accuracy correction applies to the observed basis, not a future promise. */
  observedBasisOnly?: true;
  /** Source-backed inference, not an explicit user Done decision. Day is
   * when completion was observed, not necessarily when the action occurred. */
  completionEvidence?: { sourceId: string; observedAt: string };
};
export type ActionableMemoryTarget =
  | { kind: "open-loop"; commitment: string; owner: string }
  | { kind: "opportunity"; id: string };
export type DismissedConnectionSubject = {
  kind: "fact" | "thread" | "reason" | "opportunity" | "commitment";
  description: string;
  sourceIds: string[];
  dismissedAt: string;
  /** Older/general dismissals remain compatible; Home feedback is limited to Home. */
  scope?: "home";
  reason?: "not-important";
};

export type RelationshipLabelSuggestion<T extends string> = {
  value: T;
  sourceIds: string[];
  lastSuggestedAt: string;
  verification: "Unverified";
};

export type RelationshipLabelAuthority = "user-confirmed" | "legacy-unverified" | "inferred-only";

export const relationshipIntentionModes = ["Stay in Touch", "Stay Connected", "Stay Close"] as const;
export type RelationshipIntentionMode = (typeof relationshipIntentionModes)[number];

export type RelationshipIntention = {
  mode: RelationshipIntentionMode | null;
  desiredOutcome: string;
  confirmedAt: string;
};

export type RelationshipRecord = {
  id: string;
  personLabel: string;
  // Present on new quick-capture records or after explicit name correction.
  personLabelAuthority?: "inferred-unverified" | "user-confirmed";
  createdAt: string;
  updatedAt: string;
  lastInteractionAt: string | null;
  /** Independent contact date before the first retained Gmail import.
   * Shared with reversible Granola imports. Never capture a removable provider day as independent.
   * Used only for source-aware removal, never as a new contact event. */
  gmailBaselineContactDay?: string | null;
  /** Changes on explicit Gmail-memory removal, invalidating older approvals. */
  gmailMemoryRevision?: string;
  classification: RelationshipInference["classification"]["value"];
  relationshipContexts: RelationshipContextValue[];
  relationshipRoles: RelationshipRoleValue[];
  // Set only by the user. Older saved relationships legitimately have no intention yet.
  intention?: RelationshipIntention | null;
  /** Undefined = use a working suggestion. Zero = no cadence-based prompts.
   * Other values are explicitly chosen by the user, not an inference of closeness. */
  contactCadenceDays?: number;
  /** Dismiss one exact contact-date/interval cycle, not the relationship. */
  dismissedCadenceCycle?: string;
  // Missing on older local records: their saved labels have unknown origin.
  labelAuthority?: RelationshipLabelAuthority;
  inferredRelationshipContexts?: RelationshipLabelSuggestion<RelationshipContextValue>[];
  inferredRelationshipRoles?: RelationshipLabelSuggestion<RelationshipRoleValue>[];
  disposition: RelationshipInference["disposition"]["value"];
  currentState: RelationshipInference["currentState"]["value"];
  tags: string[];
  history: RelationshipInference["history"];
  openLoops: Array<{
    commitment: string;
    owner: string;
    status: "Open" | "Overdue" | "Unclear";
    sourceIds: string[];
    userConfirmed?: true;
  }>;
  // Missing in older local JSON records.
  actionableMemoryFeedback?: ActionableMemoryFeedback[];
  dismissedConnectionSubjects?: DismissedConnectionSubject[];
  reasonsToEngage: Array<{
    reason: string;
    sourceIds: string[];
  }>;
  unknowns: string[];
  confidence: RelationshipInference["confidence"];
  identities: RelationshipIdentity[];
  durableFacts: DurableRelationshipFact[];
  activeThreads: ActiveRelationshipThread[];
  stewardshipOpportunities: StewardshipOpportunity[];
  sources: RelationshipSource[];
};

export type InteractionExtraction = {
  summary: string;
  relationshipContexts: RelationshipContextValue[];
  relationshipRoles: RelationshipRoleValue[];
  tags: string[];
  durableFacts: Array<{
    existingFactId: string;
    category: DurableRelationshipFact["category"];
    label: string;
    value: string;
  }>;
  activeThreads: Array<{
    existingThreadId: string;
    topic: string;
    state: string;
    whyItMatters: string;
    nextChangeSignal: string;
  }>;
  openLoops: Array<{
    commitment: string;
    owner: string;
    status: "Open" | "Overdue" | "Unclear";
  }>;
  stewardshipOpportunities: Array<{
    reason: string;
    trigger: string;
  }>;
  unknowns: string[];
  /** Only server-issued candidate tokens validated against transient evidence. */
  completedCommitmentTokens?: string[];
};

export function createRelationshipRecord(
  personLabel: string,
  inference: RelationshipInference,
  sources: RelationshipSource[],
  now = new Date(),
): RelationshipRecord {
  const timestamp = now.toISOString();
  return {
    id: randomUUID(),
    personLabel: personLabel.trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
    lastInteractionAt: inference.history.latestObservedMeaningfulInteraction || null,
    classification: inference.classification.value,
    relationshipContexts: [],
    relationshipRoles: [],
    intention: null,
    labelAuthority: "inferred-only",
    inferredRelationshipContexts: uniqueSuggestions(inference.relationshipContexts, sources),
    inferredRelationshipRoles: uniqueSuggestions(inference.relationshipRoles, sources),
    disposition: inference.disposition.value,
    currentState: inference.currentState.value,
    tags: unique(inference.tags.map((tag) => tag.label)),
    history: inference.history,
    openLoops: inference.openLoops.map((loop) => ({
      commitment: loop.commitment,
      owner: loop.owner,
      status: loop.status,
      sourceIds: loop.evidenceIds,
    })),
    actionableMemoryFeedback: [],
    dismissedConnectionSubjects: [],
    reasonsToEngage: inference.reasonsToEngage.map((reason) => ({
      reason: reason.reason,
      sourceIds: reason.evidenceIds,
    })),
    unknowns: inference.unknowns,
    confidence: inference.confidence,
    identities: [],
    durableFacts: [],
    activeThreads: [],
    stewardshipOpportunities: [],
    sources,
  };
}

export function createManualRelationshipRecord(
  personLabel: string,
  context?: RelationshipContextValue | RelationshipContextValue[],
  role?: RelationshipRoleValue | RelationshipRoleValue[],
  now = new Date(),
): RelationshipRecord {
  const timestamp = now.toISOString();
  const relationshipContexts = unique(
    (Array.isArray(context) ? context : context ? [context] : []),
  );
  const relationshipRoles = unique(
    (Array.isArray(role) ? role : role ? [role] : []),
  );
  return {
    id: randomUUID(),
    personLabel: personLabel.trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
    lastInteractionAt: null,
    classification: classificationForContexts(relationshipContexts),
    relationshipContexts,
    relationshipRoles,
    intention: null,
    labelAuthority: "user-confirmed",
    inferredRelationshipContexts: [],
    inferredRelationshipRoles: [],
    disposition: "Relationship worth managing",
    currentState: "Unclear",
    tags: [],
    history: {
      earliestObservedMeaningfulInteraction: "",
      latestObservedMeaningfulInteraction: "",
      pattern: "Created manually; historical relationship evidence has not been reconstructed yet.",
      evidenceIds: [],
    },
    openLoops: [],
    actionableMemoryFeedback: [],
    dismissedConnectionSubjects: [],
    reasonsToEngage: [],
    unknowns: ["Historical relationship evidence has not been reconstructed yet."],
    confidence: "Low",
    identities: [],
    durableFacts: [],
    activeThreads: [],
    stewardshipOpportunities: [],
    sources: [{
      id: "manual:" + randomUUID(),
      source: "manual",
      observedAt: timestamp.slice(0, 10),
      label: "User-confirmed relationship",
    }],
  };
}

export function createDiscoveredRelationshipRecord(
  seed: DiscoveredRelationshipSeed,
  contexts: RelationshipContextValue[] = [],
  roles: RelationshipRoleValue[] = [],
  now = new Date(),
): RelationshipRecord {
  const timestamp = now.toISOString();
  const observedAt = seed.lastObservedAt ?? timestamp.slice(0, 10);
  const source: RelationshipSource = {
    id: "gmail-metadata:" + randomUUID(),
    source: "gmail",
    observedAt,
    label: "Gmail metadata discovery",
  };
  const relationshipContexts = unique(contexts);
  const relationshipRoles = unique(roles);
  const evidence = seed.evidenceSummary.map((item) => item.trim()).filter(Boolean).join(" ");

  return {
    id: randomUUID(),
    personLabel: seed.personLabel.trim(),
    createdAt: timestamp,
    updatedAt: timestamp,
    lastInteractionAt: seed.lastObservedAt,
    classification: classificationForContexts(relationshipContexts),
    relationshipContexts,
    relationshipRoles,
    intention: null,
    labelAuthority: "user-confirmed",
    inferredRelationshipContexts: [],
    inferredRelationshipRoles: [],
    disposition: "Relationship worth managing",
    currentState: "Unclear",
    tags: [],
    history: {
      earliestObservedMeaningfulInteraction: "",
      latestObservedMeaningfulInteraction: seed.lastObservedAt ?? "",
      pattern: [
        "Surfaced by bounded, metadata-only Gmail discovery.",
        seed.uncertainty ? "Discovery signal: " + seed.uncertainty + "." : "",
        evidence,
      ].filter(Boolean).join(" "),
      evidenceIds: [source.id],
    },
    openLoops: [],
    actionableMemoryFeedback: [],
    dismissedConnectionSubjects: [],
    reasonsToEngage: [],
    unknowns: [
      "Message content and full relationship history have not been reconstructed.",
      "Gmail discovery is bounded and incomplete; other channels may contain important context.",
    ],
    confidence: "Low",
    identities: [{
      id: randomUUID(),
      kind: seed.identity.kind,
      value: seed.identity.value.trim().toLowerCase(),
      source: seed.identity.source,
      label: seed.identity.label.trim(),
      confirmed: true,
      sourceIds: [source.id],
    }],
    durableFacts: [],
    activeThreads: [],
    stewardshipOpportunities: [],
    sources: [source],
  };
}

export type EditableRelationshipField = "name" | "labels" | "intention";

/** Compare just what this form can replace, including owner confirmation. */
export function relationshipEditBasis(record: RelationshipRecord, field: EditableRelationshipField) {
  switch (field) {
    case "name": return JSON.stringify([record.personLabel, record.personLabelAuthority]);
    case "labels": return JSON.stringify([record.relationshipContexts, record.relationshipRoles, record.labelAuthority]);
    case "intention": return JSON.stringify([record.intention?.mode, record.intention?.desiredOutcome, record.intention?.confirmedAt]);
  }
}

export function replaceRelationshipLabels(
  record: RelationshipRecord,
  contexts: RelationshipContextValue[],
  roles: RelationshipRoleValue[],
  now = new Date(),
): RelationshipRecord {
  const relationshipContexts = unique(contexts);
  const relationshipRoles = unique(roles);
  return {
    ...record,
    updatedAt: now.toISOString(),
    classification: classificationForContexts(relationshipContexts),
    relationshipContexts,
    relationshipRoles,
    labelAuthority: "user-confirmed",
    inferredRelationshipContexts: (record.inferredRelationshipContexts ?? []).filter(
      (item) => !relationshipContexts.includes(item.value),
    ),
    inferredRelationshipRoles: (record.inferredRelationshipRoles ?? []).filter(
      (item) => !relationshipRoles.includes(item.value),
    ),
  };
}

export function replaceRelationshipIntention(
  record: RelationshipRecord,
  mode: RelationshipIntentionMode | null,
  desiredOutcome: string,
  now = new Date(),
): RelationshipRecord {
  if (mode !== null && !relationshipIntentionModes.includes(mode)) {
    throw new Error("Invalid relationship intention mode.");
  }
  const outcome = desiredOutcome.trim();
  if (outcome.length > 600) {
    throw new Error("Relationship outcome must be 600 characters or fewer.");
  }
  const timestamp = now.toISOString();
  return {
    ...record,
    updatedAt: timestamp,
    intention: mode !== null || outcome
      ? { mode, desiredOutcome: outcome, confirmedAt: timestamp }
      : null,
  };
}

/**
 * Retire or replace an individually identified actionable memory.
 * Original source IDs remain in the audit trail even when the active
 * item is hidden. Corrected replacements are explicitly user-confirmed.
 */
export function correctActionableMemory(
  record: RelationshipRecord,
  target: ActionableMemoryTarget,
  disposition: ActionableMemoryDisposition,
  replacement: { text?: string; context?: string } = {},
  now = new Date(),
  observedBasisOnly = false,
): RelationshipRecord {
  if (!["Done", "Not relevant", "Incorrect", "Edit"].includes(disposition)) {
    throw new Error("Unsupported memory correction.");
  }

  let key: string;
  let originalText: string;
  let originalContext: string;
  let sourceIds: string[];
  let status: "Open" | "Overdue" | "Unclear" = "Open";

  if (target.kind === "open-loop") {
    const current = record.openLoops.find((item) =>
      actionableKey("open-loop", item.commitment, item.owner) ===
      actionableKey("open-loop", target.commitment, target.owner));
    if (!current) throw new Error("Actionable memory not found.");
    key = actionableKey("open-loop", current.commitment, current.owner);
    originalText = current.commitment;
    originalContext = current.owner;
    sourceIds = [...current.sourceIds];
    status = current.status;
  } else if (target.kind === "opportunity") {
    const current = record.stewardshipOpportunities.find((item) => item.id === target.id);
    if (!current) throw new Error("Actionable memory not found.");
    key = actionableKey("opportunity", current.reason, current.trigger);
    originalText = current.reason;
    originalContext = current.trigger;
    sourceIds = [...current.sourceIds];
  } else {
    throw new Error("Unknown actionable memory target.");
  }

  const text = replacement.text?.trim() ?? "";
  const context = replacement.context?.trim() || originalContext;
  if (disposition === "Edit" && (text.length < 4 || text.length > 500 ||
      context.length < 1 || context.length > 240 ||
      (normalize(text) === normalize(originalText) && normalize(context) === normalize(originalContext)))) {
    throw new Error("Provide a meaningful corrected description (4–500 characters) or context.");
  }
  const timestamp = now.toISOString();
  const feedback: ActionableMemoryFeedback = {
    kind: target.kind, key, disposition,
    originalText, originalContext, sourceIds,
    decidedAt: timestamp,
    ...(disposition === "Edit" ? { replacement: { text, context } } : {}),
    ...(observedBasisOnly && disposition === "Incorrect" ? { observedBasisOnly: true as const } : {}),
  };
  const newSource: RelationshipSource | null = disposition === "Edit" ? {
    id: "manual-correction:" + randomUUID(),
    source: "manual", observedAt: timestamp.slice(0, 10),
    label: "User-confirmed memory correction",
  } : null;
  const openLoops = record.openLoops.filter(
    (item) => actionableKey("open-loop", item.commitment, item.owner) !== key);
  const opportunities = record.stewardshipOpportunities.filter(
    (item) => actionableKey("opportunity", item.reason, item.trigger) !== key);

  if (newSource) {
    if (target.kind === "open-loop") {
      openLoops.push({
        commitment: text, owner: context, status, sourceIds: [newSource.id], userConfirmed: true,
      });
    } else {
      opportunities.push({
        id: randomUUID(), reason: text, trigger: context,
        sourceIds: [newSource.id], observedAt: timestamp.slice(0, 10), userConfirmed: true,
      });
    }
  }
  return {
    ...record,
    updatedAt: timestamp,
    actionableMemoryFeedback: [...(record.actionableMemoryFeedback ?? []), feedback],
    openLoops,
    stewardshipOpportunities: opportunities,
    sources: newSource ? [...record.sources, newSource] : record.sources,
  };
}

function actionableKey(kind: ActionableMemoryKind, content: string, context: string) {
  return JSON.stringify([kind, normalize(content), normalize(context)]);
}

function wasActionableMemoryRetired(
  record: RelationshipRecord, key: string, sourceId: string,
) {
  return (record.actionableMemoryFeedback ?? []).some((feedback) =>
    feedback.key === key &&
    ((feedback.disposition !== "Done" && feedback.disposition !== "Outcome unknown after source removal" && !feedback.observedBasisOnly) || feedback.sourceIds.includes(sourceId)));
}

type OpenLoop = RelationshipRecord["openLoops"][number];

function openLoopKey(loop: Pick<OpenLoop, "commitment" | "owner">) {
  return actionableKey("open-loop", loop.commitment, loop.owner);
}

export function samePromiseKey(loop: Pick<OpenLoop, "commitment" | "owner">, person: string) {
  return JSON.stringify([promiseActor(loop.owner, person) ?? normalize(loop.owner),
    promiseActionKey(loop.commitment)?.replace(/^(email|share):/, "send:") ?? normalize(loop.commitment)]);
}

function datedPromiseBasis(ids: string[], sources: ReadonlyMap<string, RelationshipSource>) {
  if (!ids.length) return null;
  const basis: [string, string][] = [];
  for (const id of [...new Set(ids)].sort()) {
    const source = sources.get(id);
    if (!source || source.assumedMeetingYear || source.uncertainInteractionDate ||
        source.speakerAttribution === "uncertain" || !validPastDate(source.observedAt, source.observedAt)) return null;
    basis.push([id, source.observedAt]);
  }
  return basis;
}

function originalPromise(item: ActionableMemoryFeedback): OpenLoop {
  return { commitment: item.originalText, owner: item.originalContext, sourceIds: item.sourceIds, status: "Open" };
}

/** Both active promises and withdrawn outcomes have an independent, dated
 * promise basis. A withdrawn outcome is never added to the active list. */
export function commitmentCompletionCandidates(record: RelationshipRecord, day: string) {
  if (!validPastDate(day, day)) return [];
  const sources = new Map(record.sources.map(source => [source.id, source]));
  const history = (record.actionableMemoryFeedback ?? []).filter(item => item.kind === "open-loop");
  const targets: { loop: OpenLoop; historyItem?: ActionableMemoryFeedback }[] = [
    ...record.openLoops.map(loop => ({ loop })),
    ...history.map(historyItem => ({ loop: originalPromise(historyItem), historyItem })),
  ];
  const dated = targets.map(target => ({
    ...target, key: samePromiseKey(target.loop, record.personLabel), basis: datedPromiseBasis(target.loop.sourceIds, sources),
  }));

  return dated.flatMap(target => {
    const { loop, basis, historyItem } = target;
    if (historyItem && historyItem.disposition !== "Outcome unknown after source removal") return [];
    if (!basis || loop.userConfirmed || loop.status === "Unclear" || !loop.commitment.trim() || !loop.owner.trim() ||
        basis.some(([, date]) => date >= day)) return [];
    const days = basis.map(([, date]) => date).sort();
    const competing = dated.some(other => {
      if (other === target || other.key !== target.key) return false;
      const decision = other.historyItem;
      if (!historyItem && !decision) return true;
      // Existing decisions cannot be overwritten. An earlier, separately
      // concluded episode does not make fulfillment of a newer one ambiguous.
      if (decision && decision.disposition !== "Outcome unknown after source removal") {
        if (!historyItem) return false;
        if (other.loop.sourceIds.some(id => loop.sourceIds.includes(id))) return true;
        const end = decision.completionEvidence?.observedAt ?? captureLocalDay(decision.decidedAt);
        if (validPastDate(end, day) && end < days[0]) return false;
      }
      // Only an entirely later promise can be excluded as the subject of
      // this observation. Same-day renewals and missing dates are ambiguous.
      return !other.basis || other.basis.some(([, date]) => date <= day);
    });
    if (competing) return [];
    const token = createHash("sha256").update(JSON.stringify([
      record.id, record.personLabel, loop.commitment, loop.owner, loop.status, basis,
      historyItem ? ["withdrawn", historyItem.decidedAt, record.gmailMemoryRevision] : "active",
    ])).digest("hex");
    return [{ token, loop, historyItem, latestPromiseDay: days.at(-1)! }];
  });
}

export function applyObservedCommitmentCompletions(
  record: RelationshipRecord, extraction: Pick<InteractionExtraction, "completedCommitmentTokens" | "openLoops">,
  source: RelationshipSource, now: Date,
): RelationshipRecord {
  const tokens = new Set(extraction.completedCommitmentTokens);
  if (!tokens.size || (!["manual", "transcript"].includes(source.source) && !(source.source === "gmail" && source.gmailImport)) ||
      source.speakerAttribution === "uncertain" || source.assumedMeetingYear || source.uncertainInteractionDate ||
      record.sources.some(item => item.id === source.id) ||
      !validPastDate(source.observedAt, captureLocalDay(now.toISOString()))) return record;

  // A renewal in the completing interaction leaves the promise open.
  const renewed = new Set(extraction.openLoops.map(loop => samePromiseKey(loop, record.personLabel)));
  const completed = new Set<OpenLoop>();
  const feedback: ActionableMemoryFeedback[] = [];
  const resolved = new Map<ActionableMemoryFeedback, ActionableMemoryFeedback>();
  for (const { token, loop, historyItem } of commitmentCompletionCandidates(record, source.observedAt)) {
    const key = openLoopKey(loop);
    if (!tokens.has(token) || renewed.has(samePromiseKey(loop, record.personLabel))) continue;
    const outcome: ActionableMemoryFeedback = {
      kind: "open-loop", key, disposition: "Done",
      originalText: loop.commitment, originalContext: loop.owner,
      sourceIds: [...loop.sourceIds], decidedAt: now.toISOString(),
      completionEvidence: { sourceId: source.id, observedAt: source.observedAt },
    };
    if (historyItem) resolved.set(historyItem, outcome);
    else {
      completed.add(loop);
      feedback.push(outcome);
    }
  }
  if (!feedback.length && !resolved.size) return record;
  return {
    ...record,
    openLoops: record.openLoops.filter(loop => !completed.has(loop)),
    actionableMemoryFeedback: [...(record.actionableMemoryFeedback ?? []).map(item => resolved.get(item) ?? item), ...feedback],
  };
}

/** A distinct source can backfill an old promise. After Done, only a
 * demonstrably later observation can establish another matching obligation. */
function predatesCompletion(feedback: ActionableMemoryFeedback, source: RelationshipSource,
  sources: ReadonlyMap<string, RelationshipSource>) {
  if (feedback.disposition !== "Done" && feedback.disposition !== "Outcome unknown after source removal") return false;
  if (source.assumedMeetingYear || source.uncertainInteractionDate || !validPastDate(source.observedAt, source.observedAt)) return true;
  if (feedback.disposition === "Outcome unknown after source removal") {
    const basis = datedPromiseBasis(feedback.sourceIds, sources);
    return !basis || basis.some(([, day]) => day >= source.observedAt);
  }
  const closedOn = feedback.completionEvidence?.observedAt ?? captureLocalDay(feedback.decidedAt);
  return !validPastDate(closedOn, closedOn) || source.observedAt <= closedOn;
}

function mergeActiveOpenLoops(
  record: RelationshipRecord, incoming: InteractionExtraction["openLoops"], source: RelationshipSource,
): OpenLoop[] {
  const result = [...record.openLoops];
  const sources = new Map(record.sources.map(item => [item.id, item]));
  for (const item of incoming) {
    if (!item.commitment.trim() || !item.owner.trim() || isConditionalIntention(item.commitment) || isRoutineCourtesy(item.commitment)) continue;
    const key = openLoopKey(item);
    if (wasActionableMemoryRetired(record, key, source.id) ||
        record.actionableMemoryFeedback?.some(feedback => feedback.kind === "open-loop" &&
          samePromiseKey({ commitment: feedback.originalText, owner: feedback.originalContext }, record.personLabel) ===
            samePromiseKey(item, record.personLabel) && predatesCompletion(feedback, source, sources))) continue;

    const matches = result.filter(saved => openLoopKey(saved) === key);
    if (matches.length > 1) continue;
    const prior = matches[0];
    if (!prior) {
      result.push({ ...item, sourceIds: [source.id] });
    } else if (!prior.userConfirmed && !prior.sourceIds.includes(source.id) &&
        !prior.sourceIds.some(id => (sources.get(id)?.observedAt ?? "") > source.observedAt)) {
      result[result.indexOf(prior)] = { ...prior, status: item.status, sourceIds: [...prior.sourceIds, source.id] };
    }
  }
  return result;
}

export function mergeInteractionIntoRelationship(
  record: RelationshipRecord,
  extraction: InteractionExtraction,
  source: RelationshipSource,
  now = new Date(),
): RelationshipRecord {
  const reconciled = applyObservedCommitmentCompletions(record, extraction, source, now);
  return {
    ...reconciled,
    updatedAt: now.toISOString(),
    lastInteractionAt: maxDate(record.lastInteractionAt, source.observedAt),
    // Model suggestions never modify user-selected or legacy saved labels.
    inferredRelationshipContexts: mergeSuggestedLabels(
      record.inferredRelationshipContexts ?? [], extraction.relationshipContexts, record.relationshipContexts,
      record.labelAuthority === "user-confirmed", source,
    ),
    inferredRelationshipRoles: mergeSuggestedLabels(
      record.inferredRelationshipRoles ?? [], extraction.relationshipRoles, record.relationshipRoles,
      record.labelAuthority === "user-confirmed", source,
    ),
    tags: unique([...record.tags, ...extraction.tags]),
    currentState: source.granola || source.messageExchange ? record.currentState : "Active",
    openLoops: source.speakerAttribution === "uncertain" ? record.openLoops :
      mergeActiveOpenLoops(reconciled, extraction.openLoops, source),
    unknowns: unique([...record.unknowns, ...extraction.unknowns]),
    durableFacts: mergeFacts(record.durableFacts, extraction.durableFacts, source, record.sources),
    activeThreads: source.messageExchange ? record.activeThreads : mergeThreads(record.activeThreads, extraction.activeThreads, source),
    stewardshipOpportunities: source.messageExchange || source.granola || source.speakerAttribution==="uncertain"||
      (record.lastInteractionAt!==null&&source.observedAt<record.lastInteractionAt)
      ?record.stewardshipOpportunities:[
      ...record.stewardshipOpportunities.filter((item) => item.userConfirmed === true),
      ...extraction.stewardshipOpportunities
        .filter((item) => !wasActionableMemoryRetired(
          record, actionableKey("opportunity", item.reason, item.trigger), source.id))
        .filter((item) => !record.stewardshipOpportunities.some((saved) => saved.userConfirmed &&
          actionableKey("opportunity", saved.reason, saved.trigger) ===
          actionableKey("opportunity", item.reason, item.trigger)))
        .map((item) => ({
          id: randomUUID(), ...item, sourceIds: [source.id],
          observedAt: source.observedAt,
        })),
    ],
    sources: mergeByKey(record.sources, [source], (item) => item.id),
  };
}

function uniqueSuggestions<T extends string>(
  items: Array<{ value: T; evidenceIds: string[] }>,
  sources: RelationshipSource[],
): RelationshipLabelSuggestion<T>[] {
  const suggestions: RelationshipLabelSuggestion<T>[] = [];
  for (const item of items) {
    const existing = suggestions.find((label) => label.value === item.value);
    if (existing) {
      existing.sourceIds = unique([...existing.sourceIds, ...item.evidenceIds]);
    } else {
      suggestions.push({
        value: item.value,
        sourceIds: unique(item.evidenceIds),
        lastSuggestedAt: sources[0]?.observedAt ?? "",
        verification: "Unverified",
      });
    }
  }
  return suggestions;
}

function mergeSuggestedLabels<T extends string>(
  existing: RelationshipLabelSuggestion<T>[],
  incoming: T[],
  recordedLabels: T[],
  recordedLabelsConfirmed: boolean,
  source: RelationshipSource,
): RelationshipLabelSuggestion<T>[] {
  const result = existing.map((item) => ({ ...item, sourceIds: [...item.sourceIds] }));
  for (const value of unique(incoming)) {
    if (recordedLabelsConfirmed && recordedLabels.includes(value)) continue;
    const prior = result.find((item) => item.value === value);
    if (prior) {
      prior.sourceIds = unique([...prior.sourceIds, source.id]);
      if(source.observedAt>prior.lastSuggestedAt)prior.lastSuggestedAt=source.observedAt;
    } else {
      result.push({
        value, sourceIds: [source.id], lastSuggestedAt: source.observedAt,
        verification: "Unverified",
      });
    }
  }
  return result;
}

function mergeFacts(
  existing: DurableRelationshipFact[],
  incoming: InteractionExtraction["durableFacts"],
  source: RelationshipSource,
  priorSources: RelationshipSource[],
) {
  const result = [...existing];
  const known = new Map([...priorSources, source].map(item => [item.id, item]));
  for (const fact of incoming) {
    const meaning = locationMeaning({...fact,sourceIds:[source.id],lastObservedAt:source.observedAt},known);
    const workField=workContactField(fact);
    // Model-issued IDs are not authority to overwrite a different contact
    // value. Retain distinct dated title, employer and location observations.
    const compatible = (item: DurableRelationshipFact) => {
      if (item.sourceIds.some(id => id.startsWith("granola:") || id.startsWith("household:"))) return false;
      if (item.category === "Family" || fact.category === "Family") {
        return item.category === fact.category && normalize(item.label) === normalize(fact.label) && normalize(item.value) === normalize(fact.value);
      }
      const prior = locationMeaning(item,known);
      const priorWork=workContactField(item);
      const identityField = /^(?:(?:work|personal) )?email(?: address)?$/i;
      if (identityField.test(fact.label.trim()) || identityField.test(item.label.trim())) {
        return item.category === fact.category && normalize(item.label) === normalize(fact.label) &&
          normalize(item.value) === normalize(fact.value);
      }
      if(workField||priorWork)return workField===priorWork&&meaning===null&&prior===null&&item.value.trim()===fact.value.trim();
      if(meaning!==null||prior!==null)
        return meaning!==null&&prior===meaning&&normalize(item.value)===normalize(fact.value);
      // A historical report may add earlier evidence, but cannot overwrite
      // a later fact merely because the model returned its existing ID.
      return item.category===fact.category&&
        (source.observedAt>=item.lastObservedAt||
          (normalize(item.label)===normalize(fact.label)&&normalize(item.value)===normalize(fact.value)));
    };
    const existingIndex = fact.existingFactId
      ? result.findIndex((item) => item.id === fact.existingFactId && compatible(item))
      : -1;
    const key = normalize(fact.label) + "|" + normalize(fact.value);
    const fallbackIndex = result.findIndex(
      (item) => normalize(item.label) + "|" + normalize(item.value) === key && compatible(item),
    );
    const index = existingIndex >= 0 ? existingIndex : fallbackIndex;
    const factValue = {
      category: fact.category,
      label: fact.label,
      value: fact.value,
    };
    if (index >= 0) {
      const current = result[index];
      result[index] = {
        ...current,
        ...(source.observedAt>=current.lastObservedAt?factValue:{}),
        sourceIds: unique([...current.sourceIds, source.id]),
        firstObservedAt: source.observedAt<current.firstObservedAt?source.observedAt:current.firstObservedAt,
        lastObservedAt: source.observedAt>current.lastObservedAt?source.observedAt:current.lastObservedAt,
      };
    } else {
      result.push({
        id: randomUUID(),
        ...factValue,
        sourceIds: [source.id],
        firstObservedAt: source.observedAt,
        lastObservedAt: source.observedAt,
      });
    }
  }
  return result;
}

function mergeThreads(
  existing: ActiveRelationshipThread[],
  incoming: InteractionExtraction["activeThreads"],
  source: RelationshipSource,
) {
  const result = [...existing];
  for (const thread of incoming) {
    const existingIndex = thread.existingThreadId
      ? result.findIndex((item) => item.id === thread.existingThreadId)
      : -1;
    const key = normalize(thread.topic);
    const fallbackIndex = result.findIndex((item) => normalize(item.topic) === key);
    const index = existingIndex >= 0 ? existingIndex : fallbackIndex;
    const threadValue = {
      topic: thread.topic,
      state: thread.state,
      whyItMatters: thread.whyItMatters,
      nextChangeSignal: thread.nextChangeSignal,
    };
    if (index >= 0) {
      const current = result[index];
      result[index] = {
        ...current,
        ...(source.observedAt>=current.lastObservedAt?threadValue:{}),
        sourceIds: unique([...current.sourceIds, source.id]),
        lastObservedAt: source.observedAt>current.lastObservedAt?source.observedAt:current.lastObservedAt,
      };
    } else {
      result.push({
        id: randomUUID(),
        ...threadValue,
        sourceIds: [source.id],
        lastObservedAt: source.observedAt,
      });
    }
  }
  return result;
}

function mergeByKey<T>(existing: T[], incoming: T[], key: (item: T) => string) {
  const result = [...existing];
  const positions = new Map(result.map((item, index) => [key(item), index]));
  for (const item of incoming) {
    const itemKey = key(item);
    const index = positions.get(itemKey);
    if (index === undefined) {
      positions.set(itemKey, result.length);
      result.push(item);
    } else {
      result[index] = item;
    }
  }
  return result;
}

function classificationForContexts(
  contexts: RelationshipContextValue[],
): RelationshipInference["classification"]["value"] {
  if (contexts.includes("Family") || contexts.includes("Personal relationship")) return "Friend or family";
  if (contexts.includes("Recruiter")) return "Recruiter";
  if (contexts.includes("Current coworker")) return "Coworker";
  if (contexts.includes("Service provider")) return "Service provider";
  if (contexts.length > 0) return "Professional contact";
  return "Unknown";
}

function unique<T extends string>(items: T[]): T[] {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))] as T[];
}

function normalize(value: string) {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function maxDate(current: string | null, candidate: string) {
  if (!current) return candidate;
  return candidate > current ? candidate : current;
}

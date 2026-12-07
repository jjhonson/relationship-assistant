// Check the structural contract of saved v1 records without projecting them
// onto a new schema. Unknown fields stay in the original document.
function recordObject(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("Invalid record shape.");
}

function requiredList(record, key) {
  recordObject(record);
  if (!Array.isArray(record[key])) throw new Error("Missing or invalid " + key + " collection.");
  return record[key];
}

export function optionalList(record, key) {
  recordObject(record);
  return Object.hasOwn(record, key) ? requiredList(record, key) : [];
}

function textFields(record, keys) {
  recordObject(record);
  for (const key of keys) {
    if (typeof record[key] !== "string") throw new Error("Missing or invalid " + key + " field.");
  }
}

function optionalFields(record, keys, type = "string") {
  for (const key of keys) {
    if (Object.hasOwn(record, key) && typeof record[key] !== type) throw new Error("Invalid " + key + " field.");
  }
}

function nullableText(record, key) {
  if (record[key] !== null) textFields(record, [key]);
}

function stringList(items, key) {
  if (!items.every(item => typeof item === "string")) throw new Error("Invalid " + key + " collection entry.");
}

const requiredEvidence = {
  durableFacts: ["id", "category", "label", "value", "firstObservedAt", "lastObservedAt"],
  openLoops: ["commitment", "owner", "status"],
  activeThreads: ["id", "topic", "state", "whyItMatters", "nextChangeSignal", "lastObservedAt"],
  reasonsToEngage: ["reason"],
  stewardshipOpportunities: ["id", "reason", "trigger", "observedAt"],
};

// Older v1 people can omit these collections. An item in any generation
// still needs its own sourceIds, including an explicitly retained empty list.
const optionalEvidence = {
  identities: ["id", "kind", "value", "source", "label"],
  inferredRelationshipRoles: ["value", "lastSuggestedAt", "verification"],
  inferredRelationshipContexts: ["value", "lastSuggestedAt", "verification"],
  actionableMemoryFeedback: ["kind", "key", "disposition", "originalText", "originalContext", "decidedAt"],
  dismissedConnectionSubjects: ["kind", "description", "dismissedAt"],
};

export const evidenceCollections = [...Object.keys(requiredEvidence), ...Object.keys(optionalEvidence)];

function validateEvidence(person, fields, list) {
  for (const [key, names] of Object.entries(fields)) {
    for (const item of list(person, key)) {
      textFields(item, names);
      stringList(requiredList(item, "sourceIds"), "sourceIds");
      if (key === "openLoops" || key === "stewardshipOpportunities") optionalFields(item, ["userConfirmed"], "boolean");
    }
  }
}

const factFields = ["category", "label", "value"];
const assertionFields = ["field", "value", "confirmedAt"];

/** User-supplied navigation only. No fetch, credentials, query tokens, fragment or excerpt. */
export function validSourceReference(value) {
  if (typeof value !== "string" || value.length > 1024 || !/^https:\/\/[^/]+\/[^?#]+$/i.test(value) ||
      /[\s\\\x00-\x1f\x7f]/.test(value)) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.port &&
      /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(url.hostname) && !url.search && !url.hash;
  } catch { return false; }
}

const granolaHash = value => typeof value==="string" && /^[0-9a-f]{64}$/.test(value);
const granolaId = /^not_[a-z0-9]{14}$/;
const granolaSourceId = /^granola:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export function validGranolaLink(url) {
  return typeof url === "string" && /^https:\/\/notes\.granola\.ai\/d\/(?:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|not_[a-z0-9]{14})$/i.test(url);
}
function canonicalInstant(value) {
  return typeof value==="string" && value.length===24 && Number.isFinite(Date.parse(value)) && new Date(value).toISOString()===value;
}
function keysOnly(value,keys) {
  return value && typeof value==="object" && Object.keys(value).length===keys.length && keys.every(k=>Object.hasOwn(value,k));
}
function boundedRange(value,ms) {
  return value && canonicalInstant(value.from) && canonicalInstant(value.to) && value.from<value.to && Date.parse(value.to)-Date.parse(value.from)<=ms;
}
function validateGranola(person,source,seen) {
  const r=source.granola;
  if (!granolaSourceId.test(source.id) || source.source!=="transcript" || source.label!=="Granola conversation" ||
      source.referenceUrl!==undefined || !keysOnly(r,["scope","noteId","relationshipId","version","importedAt","digest","speakerReview","range","url","spans"]) ||
      !granolaHash(r.scope) || !granolaHash(r.digest) || (typeof r.noteId!=="string" || !granolaId.test(r.noteId)) || r.relationshipId!==person.id ||
      !canonicalInstant(r.version) || !canonicalInstant(r.importedAt) || !["named-pair","confirmed-pair"].includes(r.speakerReview) ||
      !canonicalInstant(source.observedAt+"T00:00:00.000Z") || (r.url!==null && !validGranolaLink(r.url)) ||
      (r.range!==null && (!keysOnly(r.range,["from","to"]) || !boundedRange(r.range,300000))) ||
      !Array.isArray(r.spans) || r.spans.length>8 || new Set(r.spans.map(s=>s?.claim)).size!==r.spans.length ||
      r.spans.some(s=>!keysOnly(s,["from","to","claim","turn"]) || !boundedRange(s,60000) || !granolaHash(s.claim) ||
        !granolaHash(s.turn) || (r.range && (s.from<r.range.from || s.to>r.range.to)))) throw new Error("Invalid Granola receipt.");
  const key=r.scope+":"+r.noteId;
  if (seen.has(key) || seen.has(source.id)) throw new Error("Duplicate Granola receipt.");
  seen.add(key);
  seen.add(source.id);
}

function validateRelationship(person,granolaReceipts) {
  for (const source of requiredList(person, "sources")) {
    textFields(source, ["id", "source", "observedAt", "label"]);
    if (source.id.startsWith("granola:") || Object.hasOwn(source,"granola")) validateGranola(person,source,granolaReceipts);
    if (Object.hasOwn(source, "referenceUrl") && (!(source.source === "transcript" ||
        (source.source === "manual" && source.id.startsWith("pasted:"))) || !validSourceReference(source.referenceUrl))) {
      throw new Error("Invalid conversation source reference.");
    }
    optionalFields(source, ["submissionDigest", "roleUpdateBasis", "speakerAttribution"]);
    optionalFields(source, ["roleUpdateDismissed", "assumedMeetingYear", "uncertainInteractionDate"], "boolean");
    for (const item of optionalList(source, "ownerObservations")) {
      textFields(item, ["kind", "value"]);
      optionalFields(item, ["correctedAt"]);
    }
    for (const item of optionalList(source, "contactAssertions")) textFields(item, assertionFields);
    if (source.contactAssertion !== undefined) textFields(source.contactAssertion, assertionFields);
    if (source.gmailImport !== undefined) {
      textFields(source.gmailImport, ["providerKey", "mailboxAddress", "messageId", "threadId",
        "observedInstant", "importedAt", "direction", "contactAddress"]);
      for (const fact of requiredList(source.gmailImport, "deferredFacts")) textFields(fact, factFields);
    }
  }
  textFields(person, ["id", "personLabel", "createdAt", "updatedAt", "classification", "disposition", "currentState", "confidence"]);
  nullableText(person, "lastInteractionAt");
  optionalFields(person, ["personLabelAuthority", "dismissedCadenceCycle", "gmailMemoryRevision"]);
  if (person.labelAuthority != null) textFields(person, ["labelAuthority"]);
  optionalFields(person, ["contactCadenceDays"], "number");
  if (person.gmailBaselineContactDay != null) textFields(person, ["gmailBaselineContactDay"]);
  for (const key of ["tags", "unknowns"]) stringList(requiredList(person, key), key);
  for (const key of ["relationshipContexts", "relationshipRoles"]) stringList(optionalList(person, key), key);
  textFields(person.history, ["earliestObservedMeaningfulInteraction", "latestObservedMeaningfulInteraction", "pattern"]);
  stringList(requiredList(person.history, "evidenceIds"), "evidenceIds");
  if (person.intention != null) {
    nullableText(person.intention, "mode");
    textFields(person.intention, ["desiredOutcome", "confirmedAt"]);
  }
  validateEvidence(person, requiredEvidence, requiredList);
  validateEvidence(person, optionalEvidence, optionalList);
  for (const identity of optionalList(person, "identities")) {
    if (typeof identity.confirmed !== "boolean") throw new Error("Missing or invalid identity confirmation.");
  }
  for (const item of optionalList(person, "actionableMemoryFeedback")) {
    optionalFields(item, ["observedBasisOnly"], "boolean");
    if (item.replacement !== undefined) textFields(item.replacement, ["text", "context"]);
    if (item.completionEvidence !== undefined) textFields(item.completionEvidence, ["sourceId", "observedAt"]);
  }
}

function validateCapture(capture) {
  textFields(capture, ["id", "capturedAt", "source", "note", "status", "summary"]);
  optionalFields(capture, ["reportedInteractionAt", "requestId", "submissionDigest", "sourceText", "visualDetails"]);
  nullableText(capture, "contextRelationshipId");
  for (const person of requiredList(capture, "people")) {
    textFields(person, ["name", "email", "phone", "company", "jobTitle", "city", "linkedin", "resolution"]);
    nullableText(person, "relationshipId");
    stringList(requiredList(person, "candidateIds"), "candidateIds");
    for (const fact of requiredList(person, "facts")) textFields(fact, factFields);
  }
  stringList(requiredList(capture, "sharedDetails"), "sharedDetails");
  stringList(optionalList(capture, "householdDetails"), "householdDetails");
  for (const item of requiredList(capture, "otherPeople")) textFields(item, ["name", "connection"]);
  for (const item of requiredList(capture, "commitments")) textFields(item, ["owner", "description"]);
  for (const link of optionalList(capture, "connections")) {
    textFields(link, ["id", "firstName", "secondName", "kind", "description"]);
    nullableText(link, "firstRelationshipId");
    nullableText(link, "secondRelationshipId");
    if (typeof link.dismissed !== "boolean") throw new Error("Missing or invalid connection dismissal.");
  }
}

export function validateRecordCollections(document) {
  const granolaReceipts = new Set();
  for (const person of document.relationships) validateRelationship(person,granolaReceipts);
  for (const capture of document.captures ?? []) validateCapture(capture);
  for (const moment of document.moments ?? []) {
    textFields(moment, ["id", "createdAt", "description", "reflection", "url", "consideration"]);
    optionalFields(moment, ["requestId", "submissionDigest", "submittedConsideration"]);
  }
  for (const journey of document.connectionJourneys ?? []) {
    textFields(journey, ["id", "relationshipId", "subject", "basisId", "startedAt"]);
    stringList(requiredList(journey, "basisSourceIds"), "basisSourceIds");
    for (const event of requiredList(journey, "events")) {
      textFields(event, ["id", "kind", "happenedOn", "recordedAt", "summary", "outcome"]);
      optionalFields(event, ["confirmationId"]);
    }
  }
  for (const event of document.roleAcceptances ?? []) {
    textFields(event, ["id", "day"]);
    optionalFields(event, ["retracted"], "boolean");
    for (const match of requiredList(event, "matches")) {
      textFields(match, ["personId", "sourceId"]);
      optionalFields(match, ["dismissal"]);
    }
    for (const receipt of requiredList(event, "requests")) textFields(receipt, ["id", "scope"]);
  }
}

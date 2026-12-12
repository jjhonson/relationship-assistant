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
  const reviewKeys=["encounterDateReview","correspondentReview"].filter(k=>r && Object.hasOwn(r,k));
  if (reviewKeys.some(k=>r[k]!=="owner-confirmed" || !r.observations)) throw new Error("Invalid Granola review decision.");
  if (!granolaSourceId.test(source.id) || source.source!=="transcript" || source.label!=="Granola conversation" ||
      source.referenceUrl!==undefined || (r?.correspondentReview && (r.speakerReview !== "confirmed-pair" || r.spans?.length !== 0)) ||
      !keysOnly(r,[...reviewKeys,...(r && Object.hasOwn(r,"observations") ? ["observations"] : []),"scope","noteId","relationshipId","version","importedAt","digest","speakerReview","range","url","spans"]) ||
      !granolaHash(r.scope) || !granolaHash(r.digest) || (typeof r.noteId!=="string" || !granolaId.test(r.noteId)) || r.relationshipId!==person.id ||
      !canonicalInstant(r.version) || !canonicalInstant(r.importedAt) || !["named-pair","confirmed-pair"].includes(r.speakerReview) ||
      !canonicalInstant(source.observedAt+"T00:00:00.000Z") || (r.url!==null && !validGranolaLink(r.url)) ||
      (r.range!==null && (!keysOnly(r.range,["from","to"]) || !boundedRange(r.range,300000))) ||
      !Array.isArray(r.spans) || r.spans.length>8 || new Set(r.spans.map(s=>s?.claim)).size!==r.spans.length ||
      r.spans.some(s=>!keysOnly(s,r.observations ? ["from","to","claim","turn","factId"] : ["from","to","claim","turn"]) || !boundedRange(s,60000) || !granolaHash(s.claim) ||
        !granolaHash(s.turn) || (r.range && (s.from<r.range.from || s.to>r.range.to)))) throw new Error("Invalid Granola receipt.");
  if (Object.hasOwn(r,"observations")) {
    const o=r.observations;
    const rows=(items,keys)=>Array.isArray(items) && items.length<=20 && items.every(item=>keysOnly(item,keys) &&
      keys.every(k=>typeof item[k]==="string" && item[k].trim() && item[k].length<=500));
    if (!keysOnly(o,["metadata","threads","promises"]) || !granolaHash(o.metadata) ||
        !rows(o.threads,["topic","state"]) || !rows(o.promises,["commitment","owner"]))
      throw new Error("Invalid Granola observations.");
    const facts=requiredList(person,"durableFacts").filter(f=>f.sourceIds?.includes(source.id) || f.id?.startsWith(source.id+":"));
    if (!Object.hasOwn(person,"gmailBaselineContactDay") || (person.gmailBaselineContactDay!==null &&
        !canonicalInstant(person.gmailBaselineContactDay+"T00:00:00.000Z")) ||
        r.spans.some(span=>!facts.some(f=>f.id===span.factId)) || new Set(r.spans.map(s=>s.factId)).size!==r.spans.length ||
        facts.length>40 || new Set(facts.map(f=>f.id)).size!==facts.length || facts.some(f=>
      !f.id.startsWith(source.id+":fact:") || !/^(?:[0-9]|[1-3][0-9])$/.test(f.id.slice((source.id+":fact:").length)) ||
      !["Family","Location","Interest","Work","Personal","Other"].includes(f.category) ||
      ![f.label,f.value].every(v=>typeof v==="string" && v.trim() && v.length<=500) ||
      f.sourceIds.length!==1 || f.sourceIds[0]!==source.id || f.firstObservedAt!==source.observedAt || f.lastObservedAt!==source.observedAt))
      throw new Error("Invalid Granola fact reference.");
  }
  const key=r.scope+":"+r.noteId;
  if (seen.has(key) || seen.has(source.id)) throw new Error("Duplicate Granola receipt.");
  seen.add(key);
  seen.add(source.id);
}

export function validatePastedObservations(source) {
  const data = source.pastedObservations;
  const short = s => typeof s === "string" && s.trim() && s.length <= 500;
  if (source.source !== "manual" || !source.id.startsWith("pasted:") || source.messageExchange ||
      !keysOnly(data,data?.limited === true ? ["topics","facts","limited"] : ["topics","facts"]) || !Array.isArray(data.topics) || data.topics.length > 20 ||
      data.topics.some(t => !keysOnly(t,["topic","state"]) || !short(t.topic) || !short(t.state)) ||
      !Array.isArray(data.facts) || data.facts.length > 20 || data.facts.some(f =>
        !keysOnly(f,factFields) || !["Family","Location","Interest","Work","Personal","Other"].includes(f.category) ||
        !short(f.label) || !short(f.value))) throw new Error("Invalid pasted observations.");
}

function validateRelationship(person,granolaReceipts) {
  for (const source of requiredList(person, "sources")) {
    textFields(source, ["id", "source", "observedAt", "label"]);
    if (Object.hasOwn(source,"pastedObservations")) validatePastedObservations(source);
    if (Object.hasOwn(source,"messageExchange")) {
      const m = source.messageExchange;
      const clock = value => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
      if (source.source !== "manual" || !source.id.startsWith("pasted:") || !granolaHash(source.submissionDigest) ||
          !canonicalInstant(source.observedAt + "T00:00:00.000Z") || !keysOnly(m,["localTime","topics"]) ||
          (m.localTime !== null && !(Array.isArray(m.localTime) && m.localTime.length === 2 &&
            m.localTime.every(clock) && m.localTime[0] <= m.localTime[1])) ||
          !Array.isArray(m.topics) || m.topics.length > 20 || m.topics.some(t=>!keysOnly(t,["topic","state"]) ||
            ![t.topic,t.state].every(v=>typeof v === "string" && v.trim() && v.length <= 500)))
        throw new Error("Invalid pasted message receipt.");
    }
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
  const owners=new Map(document.relationships.flatMap(p=>p.sources.filter(s=>s.granola).map(s=>[s.id,p.id])));
  function checkRefs(ids,personId) {
    for (const id of ids ?? []) if (typeof id==="string" && id.startsWith("granola:") && owners.get(id)!==personId)
      throw new Error("Missing or cross-person Granola source.");
  }
  for (const p of document.relationships) {
    for (const key of [...Object.keys(requiredEvidence),...Object.keys(optionalEvidence)]) {
      for (const item of p[key] ?? []) {
        checkRefs(item.sourceIds,p.id);
        checkRefs([item.completionEvidence?.sourceId],p.id);
        if (key==="durableFacts" && item.id.startsWith("granola:")) checkRefs([item.id.split(":fact:")[0]],p.id);
      }
    }
    checkRefs(p.history.evidenceIds,p.id);
    for (const source of p.sources) checkRefs([source.roleUpdateBasis],p.id);
  }
  for (const j of document.connectionJourneys ?? []) checkRefs(j.basisSourceIds,j.relationshipId);
  for (const e of document.roleAcceptances ?? []) for (const m of e.matches ?? []) checkRefs([m.sourceId],m.personId);
  for (const capture of document.captures ?? []) validateCapture(capture);
  const grant=document.calendarPreparation;
  if (grant!==undefined) {
    if (!keysOnly(grant,["purpose","id","account","calendar","createdAt","revision","refreshedAt","coverage","excluded"]) ||
        grant.purpose!=="upcoming-preparation-v1" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(grant.id) ||
        ![grant.account,grant.calendar].every(s=>typeof s==="string" && s.length>0 && s.length<=256) ||
        !canonicalInstant(grant.createdAt) || !Number.isSafeInteger(grant.revision) || grant.revision<0 || !Array.isArray(grant.excluded) || grant.excluded.length>100 ||
        !grant.excluded.every(granolaHash) || new Set(grant.excluded).size!==grant.excluded.length ||
        !(grant.refreshedAt===null && grant.coverage===null || canonicalInstant(grant.refreshedAt) && ["complete","partial","truncated"].includes(grant.coverage)))
      throw Error("Invalid calendar preparation permission.");
  }
  const calendarKeys=new Set();
  for (const moment of document.moments ?? []) {
    textFields(moment, ["id", "createdAt", "description", "reflection", "url", "consideration"]);
    optionalFields(moment, ["requestId", "submissionDigest", "submittedConsideration"]);
    if ((moment.declaration !== undefined && !["objective","preference"].includes(moment.declaration)) ||
        (moment.correctedAt !== undefined && !canonicalInstant(moment.correctedAt)) ||
        (moment.submittedDescriptionHash !== undefined && (!moment.requestId || !granolaHash(moment.submittedDescriptionHash))) ||
        (moment.selectedEvent && (moment.declaration || moment.correctedAt || moment.submittedDescriptionHash)))
      throw Error("Invalid personal statement.");
    if (moment.homePlan !== undefined) {
      const plan=moment.homePlan;
      const dated=day=>typeof day==="string" && canonicalInstant(day+"T00:00:00.000Z");
      if (!keysOnly(plan,plan && Object.hasOwn(plan,"feedback")?["day","feedback"]:["day"]) || !dated(plan.day) || moment.selectedEvent) throw Error("Invalid authorized Home plan.");
      if (Object.hasOwn(plan,"feedback") && (!keysOnly(plan.feedback,["basis","decision","day"]) || !granolaHash(plan.feedback.basis) ||
          !dated(plan.feedback.day) || !["incorrect","not-relevant","later","acted"].includes(plan.feedback.decision))) throw Error("Invalid Home plan response.");
    }
    if (moment.submissionDigest?.startsWith("calendar-grant:") && (!grant || moment.submissionDigest!=="calendar-grant:"+grant.id ||
        grant.coverage!=="complete" || moment.consideration!=="private" || !moment.selectedEvent || moment.selectedEvent.account!==grant.account ||
        moment.selectedEvent.calendar!==grant.calendar || grant.excluded.includes(moment.selectedEvent.key))) throw Error("Unbound calendar preparation receipt.");
    if (moment.selectedEvent !== undefined) {
      const event=moment.selectedEvent, keys=["account","calendar","key","eventId","personId","addressHash","title","start","zone"];
      if (!keysOnly(event,event && Object.hasOwn(event,"needsRefresh")?[...keys,"needsRefresh"]:keys) ||
          !keys.every(k=>typeof event[k]==="string" && event[k].length>0 && event[k].length<=256) ||
          (event.needsRefresh!==undefined && event.needsRefresh!==true) || event.title!==moment.description || event.title.length>120 ||
          !granolaHash(event.key) || !granolaHash(event.addressHash) || !canonicalInstant(event.start) || calendarKeys.has(event.key) ||
          !document.relationships.some(person=>person.id===event.personId)) throw Error("Invalid selected calendar receipt.");
      try {new Intl.DateTimeFormat("en",{timeZone:event.zone});} catch {throw Error("Invalid selected calendar time zone.");}
      calendarKeys.add(event.key);
    }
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

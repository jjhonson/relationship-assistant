// v1 added collections incrementally. Only absent keys have legacy defaults.
export function optionalList(record, key) {
  if (!record || typeof record !== "object" || Array.isArray(record)) throw new Error("Invalid record shape.");
  if (!Object.hasOwn(record, key)) return [];
  if (!Array.isArray(record[key])) throw new Error("Unsupported " + key + " collection shape.");
  return record[key];
}

export const evidenceCollections = ["identities", "durableFacts", "openLoops", "activeThreads", "reasonsToEngage",
  "stewardshipOpportunities", "inferredRelationshipRoles", "inferredRelationshipContexts",
  "actionableMemoryFeedback", "dismissedConnectionSubjects"];

export function validateRecordCollections(document) {
  for (const person of document.relationships) {
    for (const key of evidenceCollections) {
      for (const item of optionalList(person, key)) optionalList(item, "sourceIds");
    }
    for (const key of ["relationshipContexts", "relationshipRoles", "tags", "unknowns"]) optionalList(person, key);
    if (person.history !== undefined) optionalList(person.history, "evidenceIds");
    for (const source of optionalList(person, "sources")) {
      optionalList(source, "ownerObservations");
      optionalList(source, "contactAssertions");
      if (source.gmailImport !== undefined) optionalList(source.gmailImport, "deferredFacts");
    }
  }
  for (const capture of document.captures ?? []) {
    for (const key of ["sharedDetails", "householdDetails", "connections", "otherPeople", "commitments"]) optionalList(capture, key);
    for (const person of optionalList(capture, "people")) {
      optionalList(person, "candidateIds");
      optionalList(person, "facts");
    }
  }
  for (const journey of document.connectionJourneys ?? []) {
    optionalList(journey, "events");
    optionalList(journey, "basisSourceIds");
  }
  for (const event of document.roleAcceptances ?? []) {
    if (!Array.isArray(event?.matches) || !Array.isArray(event.requests)) throw new Error("Invalid role update collections.");
  }
}

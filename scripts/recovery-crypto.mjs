/**
 * Portable, dependency-free, encrypted Relationship Agent dataset backup.
 * This module contains no network calls and never reads application secrets.
 *
 * Format 1: AES-256-GCM; scrypt with random salt, random nonce, and fixed
 * cost parameters. All dataset content, including IDs and timestamps, is
 * inside the authenticated ciphertext. The unencrypted header is just crypto
 * metadata. Changes to any header field fail validation or authentication.
 */
import {
  createCipheriv, createDecipheriv, createHash, randomBytes, scryptSync,
} from "node:crypto";

const FORMAT = "relationship-agent-encrypted-backup";
const AAD = Buffer.from("relationship-agent-encrypted-backup:v1", "utf8");
export const MAX_FILE_BYTES = 32 * 1024 * 1024;
export const MAX_DOCUMENT_BYTES = 20 * 1024 * 1024;
const KDF = Object.freeze({ name: "scrypt", N: 32768, r: 8, p: 1 });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value) {
  return typeof value === "string" && UUID.test(value);
}

function optionalList(object, key) {
  if (!object || typeof object !== "object" || Array.isArray(object)) throw new Error("Invalid record shape.");
  if (!Object.hasOwn(object, key)) return [];
  if (!Array.isArray(object[key])) throw new Error("Unsupported collection shape in " + key + ".");
  return object[key];
}

function checkReferences(ids, known) {
  for (const id of ids) {
    if (!known.has(id)) throw new Error("Record references missing evidence or a missing relationship.");
  }
}

export function validateStore(document) {
  if (!document || typeof document !== "object" || document.version !== 1 || !Array.isArray(document.relationships)) {
    throw new Error("Unsupported relationship data version or collection shape.");
  }
  if (Object.hasOwn(document, "raDatasetPurpose") && !["fictional", "personal"].includes(document.raDatasetPurpose)) {
    throw new Error("Unrecognized dataset purpose.");
  }
  for (const name of ["relationships", "captures", "moments", "connectionJourneys", "roleAcceptances"]) {
    const seen = new Set();
    for (const record of optionalList(document, name)) {
      if (!isUuid(record?.id) || seen.has(record.id.toLowerCase())) {
        throw new Error("Invalid or duplicate record in " + name + ".");
      }
      // SQL requires the payload ID to equal PostgreSQL's uuid::text.
      if (name !== "roleAcceptances" && record.id !== record.id.toLowerCase()) {
        throw new Error("Noncanonical SQL record UUID in " + name + ".");
      }
      seen.add(record.id.toLowerCase());
    }
  }
  const sourcesByPerson = new Map();
  const captureIds = new Set((document.captures ?? []).map(capture => capture.id));
  const submissionIds = new Set();
  function request(id) {
    if (!isUuid(id) || submissionIds.has(id.toLowerCase())) throw new Error("Invalid or duplicate submission identity.");
    submissionIds.add(id.toLowerCase());
  }
  for (const person of document.relationships) {
    if (typeof person.personLabel !== "string" || !person.personLabel.trim()) throw new Error("Missing relationship label.");
    const sources = optionalList(person, "sources");
    const ids = new Set();
    for (const source of sources) {
      if (typeof source?.id !== "string" || !source.id || ids.has(source.id)) throw new Error("Invalid or duplicate evidence ID.");
      ids.add(source.id);
      if (source.id.startsWith("capture:")) checkReferences([source.id.slice(8)], captureIds);
      const [kind, id] = source.id.split(":");
      if (["profile", "pasted", "introduction", "role-update", "contact-assertion"].includes(kind) && isUuid(id) && source.id === kind + ":" + id) request(id);
      optionalList(source, "ownerObservations");
    }
    sourcesByPerson.set(person.id, ids);
    for (const source of sources) {
      if (source.roleUpdateBasis !== undefined) checkReferences([source.roleUpdateBasis], ids);
    }
    for (const key of ["identities", "durableFacts", "openLoops", "activeThreads", "reasonsToEngage",
      "stewardshipOpportunities", "inferredRelationshipRoles", "inferredRelationshipContexts",
      "actionableMemoryFeedback", "dismissedConnectionSubjects"]) {
      for (const item of optionalList(person, key)) {
        checkReferences(optionalList(item, "sourceIds"), ids);
        if (item.completionEvidence !== undefined) checkReferences([item.completionEvidence?.sourceId], ids);
      }
    }
    if (person.history !== undefined) checkReferences(optionalList(person.history, "evidenceIds"), ids);
  }
  for (const capture of document.captures ?? []) {
    if (capture.requestId !== undefined) request(capture.requestId);
    if (capture.contextRelationshipId != null) checkReferences([capture.contextRelationshipId], sourcesByPerson);
    for (const person of optionalList(capture, "people")) {
      if (person.relationshipId != null) checkReferences([person.relationshipId], sourcesByPerson);
      checkReferences(optionalList(person, "candidateIds"), sourcesByPerson);
    }
    for (const link of optionalList(capture, "connections")) {
      checkReferences([link.firstRelationshipId, link.secondRelationshipId].filter(id => id != null), sourcesByPerson);
    }
  }
  for (const moment of document.moments ?? []) if (moment.requestId !== undefined) request(moment.requestId);
  for (const journey of document.connectionJourneys ?? []) {
    const sources = sourcesByPerson.get(journey.relationshipId);
    if (!sources) throw new Error("Connection journey references a missing relationship.");
    checkReferences(optionalList(journey, "basisSourceIds"), sources);
  }
  for (const event of document.roleAcceptances ?? []) {
    if (!Array.isArray(event.matches) || !Array.isArray(event.requests)) throw new Error("Invalid role update collections.");
    for (const receipt of event.requests) {
      request(receipt.id);
      if (receipt.scope !== "home") checkReferences([receipt.scope], sourcesByPerson);
    }
    for (const match of event.matches) {
      checkReferences([match.personId], sourcesByPerson);
      checkReferences([match.sourceId], sourcesByPerson.get(match.personId));
    }
  }
  return document;
}

/** Only these three absent v1 arrays acquire SQL export defaults. The manifest
 * always authenticates the original representation, including omissions. */
export function sqlRestoreDocument(document) {
  validateStore(document);
  return { captures: [], moments: [], connectionJourneys: [], ...document };
}

// Stable across Postgres JSONB and ordinary JSON object key order; array
// order is intentionally significant and is retained exactly.
function canonicalJson(value) {
  if (Array.isArray(value)) return "[" + value.map(canonicalJson).join(",") + "]";
  if (value !== null && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(
      (key) => canonicalJson(key) + ":" + canonicalJson(value[key])
    ).join(",") + "}";
  }
  if (typeof value === "string" && (value.includes("\0") || !value.isWellFormed())) {
    throw new Error("Text cannot be represented in PostgreSQL JSONB.");
  }
  return JSON.stringify(value);
}

export function documentDigest(document) {
  return createHash("sha256").update(canonicalJson(validateStore(document)), "utf8").digest("hex");
}

function strictBase64(text, expectedLength) {
  // Buffer's decoder accepts whitespace, omitted padding and URL-safe input.
  // Bound allocation first, then require its unique standard padded encoding.
  const maximum = expectedLength ?? MAX_DOCUMENT_BYTES;
  if (typeof text !== "string" || !text.length || text.length % 4 !== 0 ||
      text.length > 4 * Math.ceil(maximum / 3) ||
      (expectedLength !== undefined && text.length !== 4 * Math.ceil(expectedLength / 3))) {
    throw new Error("Malformed encrypted backup.");
  }
  const result = Buffer.from(text, "base64");
  if (result.length > maximum || (expectedLength !== undefined && result.length !== expectedLength) ||
      result.toString("base64") !== text) throw new Error("Malformed encrypted backup.");
  return result;
}

function derive(passphrase, salt) {
  if (typeof passphrase !== "string" || passphrase.length < 16) {
    throw new Error("Use a private recovery passphrase of at least 16 characters.");
  }
  return scryptSync(passphrase, salt, 32, {
    N: KDF.N, r: KDF.r, p: KDF.p, maxmem: 128 * 1024 * 1024,
  });
}

function isProjectUrl(value) {
  return typeof value === "string" &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/.test(value);
}

export function encryptSnapshot({ ownerId, revision, document, sourceProjectUrl }, passphrase) {
  if (!isUuid(ownerId) || !Number.isSafeInteger(revision) || revision < 0 || !isProjectUrl(sourceProjectUrl)) {
    throw new Error("Invalid source dataset identity or revision.");
  }
  const digest = documentDigest(document);
  const plaintext = Buffer.from(JSON.stringify({
    formatVersion: 1,
    exportedAt: new Date().toISOString(),
    sourceOwnerId: ownerId,
    sourceProjectUrl,
    revision,
    documentSha256: digest,
    document,
  }), "utf8");
  if (plaintext.length > MAX_DOCUMENT_BYTES) {
    throw new Error("Relationship backup exceeds the supported size.");
  }
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const key = derive(passphrase, salt);
  try {
    const cipher = createCipheriv("aes-256-gcm", key, iv);
    cipher.setAAD(AAD);
    const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    const output = JSON.stringify({
      format: FORMAT,
      formatVersion: 1,
      kdf: { ...KDF, salt: salt.toString("base64") },
      cipher: { name: "aes-256-gcm", iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") },
      ciphertext: encrypted.toString("base64"),
    });
    if (Buffer.byteLength(output, "utf8") > MAX_FILE_BYTES) throw new Error("Encrypted backup exceeds supported size.");
    return output;
  } finally {
    key.fill(0);
    plaintext.fill(0);
  }
}

export function decryptSnapshot(raw, passphrase) {
  if ((typeof raw !== "string" && !Buffer.isBuffer(raw)) ||
      Buffer.byteLength(raw) > MAX_FILE_BYTES) {
    throw new Error("Invalid or oversized backup file.");
  }
  let outer;
  try { outer = JSON.parse(String(raw)); } catch { throw new Error("Invalid backup JSON."); }
  if (!outer || typeof outer !== "object" || Array.isArray(outer) ||
      outer.format !== FORMAT || outer.formatVersion !== 1 ||
      !outer.kdf || outer.kdf.name !== KDF.name ||
      outer.kdf.N !== KDF.N || outer.kdf.r !== KDF.r || outer.kdf.p !== KDF.p ||
      !outer.cipher || outer.cipher.name !== "aes-256-gcm") {
    throw new Error("Unknown or modified backup format.");
  }
  const salt = strictBase64(outer.kdf.salt, 16);
  const iv = strictBase64(outer.cipher.iv, 12);
  const tag = strictBase64(outer.cipher.tag, 16);
  const ciphertext = strictBase64(outer.ciphertext);
  const key = derive(passphrase, salt);
  let clear;
  try {
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(AAD);
    decipher.setAuthTag(tag);
    clear = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    throw new Error("Backup authentication failed: wrong passphrase or damaged file.");
  } finally {
    key.fill(0);
  }
  try {
    if (clear.length > MAX_DOCUMENT_BYTES) throw new Error("Decrypted backup is oversized.");
    let snapshot;
    try { snapshot = JSON.parse(clear.toString("utf8")); }
    catch { throw new Error("Backup contains invalid manifest JSON."); }
    if (!snapshot || snapshot.formatVersion !== 1 ||
        !isUuid(snapshot.sourceOwnerId) || !isProjectUrl(snapshot.sourceProjectUrl) ||
        !Number.isSafeInteger(snapshot.revision) || snapshot.revision < 0 ||
        typeof snapshot.exportedAt !== "string" ||
        !/^[a-f0-9]{64}$/.test(snapshot.documentSha256)) {
      throw new Error("Backup has an invalid dataset manifest.");
    }
    if (documentDigest(snapshot.document) !== snapshot.documentSha256) {
      throw new Error("Backup document integrity check failed.");
    }
    return snapshot;
  } finally {
    clear.fill(0);
  }
}

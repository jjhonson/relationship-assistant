import { fixture, personId } from "./test/recovery-document.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { decryptSnapshot, documentDigest, encryptSnapshot, MAX_DOCUMENT_BYTES, MAX_FILE_BYTES, validateStore, sqlRestoreDocument } from "./recovery-crypto.mjs";
import { selectedBackupSnapshot, readRemoteSnapshot, restoreToEmptyDataset, writeNewPrivateFile } from "./relationship-recovery.mjs";

const sourceProjectUrl = "https://fictional-source.supabase.co";
const destProjectUrl = "https://fresh-destination.supabase.co";
const sourceOwner = "11111111-1111-4111-8111-111111111111";
const restoreOwner = "22222222-2222-4222-8222-222222222222";
const passphrase = "long-private-passphrase-for-recovery-tests-only";

function snapshot(overrides = {}) {
  return { ownerId: sourceOwner, sourceProjectUrl, revision: 2, document: structuredClone(fixture), ...overrides };
}

function encrypted(overrides = {}) {
  return encryptSnapshot(snapshot(overrides), passphrase);
}

test("encrypted backup round-trips all four collections, source evidence, corrections, and unknown fields", () => {
  const ciphertext = encrypted();
  assert.ok(!ciphertext.includes("Fictional Judy"));
  assert.ok(!ciphertext.includes(personId));
  assert.ok(!ciphertext.includes("capture:"));
  const clear = decryptSnapshot(ciphertext, passphrase);
  assert.deepEqual(clear.document, fixture);
  assert.equal(clear.sourceProjectUrl, sourceProjectUrl);
  assert.equal(clear.sourceOwnerId, sourceOwner);
  assert.equal(clear.revision, 2);
  assert.equal(clear.documentSha256, documentDigest(fixture));
});

test("rejects unsafe or misplaced source references before backup", () => {
  for (const url of ["http://notes.example.test/a","https://user:pass@notes.example.test/a","https://notes.example.test/a?token=test","javascript:alert(1)",{excerpt:"Fictional passage"}]) {
    const doc = structuredClone(fixture);
    doc.relationships[0].sources[1].referenceUrl = url;
    assert.throws(() => validateStore(doc), /source reference/);
  }
  const doc = structuredClone(fixture);
  doc.relationships[0].sources[0].referenceUrl = doc.relationships[0].sources[1].referenceUrl;
  assert.throws(() => validateStore(doc), /source reference/);
});

test("rejects malformed or unbounded source snapshots and accepts older receipts without them", () => {
  const doc = structuredClone(fixture);
  const source = doc.relationships[0].sources.find(s => s.pastedObservations);
  const snapshot = source.pastedObservations;
  for (const bad of [{...snapshot, raw:"unwanted"}, {...snapshot,topics:Array(21).fill(snapshot.topics[0])},
    {...snapshot,facts:[{...snapshot.facts[0],value:"x".repeat(501)}]}]) {
    source.pastedObservations = bad;
    assert.throws(() => validateStore(doc), /Invalid pasted observations/);
  }
  delete source.pastedObservations;
  validateStore(doc);
});

test("hash comparison is independent of object key order but respects array order", () => {
  const reordered = JSON.parse(JSON.stringify(fixture));
  const first = reordered.relationships[0];
  reordered.relationships[0] = { personLabel: first.personLabel, ...first };
  assert.equal(documentDigest(fixture), documentDigest(reordered));
  const second = {
    ...first,
    sources: first.sources.filter(source => !source.granola && !source.submissionDigest),
    durableFacts: first.durableFacts.filter(fact => !fact.id.startsWith("granola:")),
    id: "88888888-8888-4888-8888-888888888888", personLabel: "Fictional Tom",
  };
  assert.notEqual(documentDigest({...fixture, relationships: [first, second]}),
    documentDigest({...fixture, relationships: [second, first]}));
  const copiedReceipt = first.sources.find(source => source.messageExchange);
  assert.throws(() => documentDigest({...fixture, relationships: [first, {
    ...second, sources: [...second.sources, copiedReceipt],
  }]}), /duplicate submission identity/);
});

test("incorrect passphrase and tampered encrypted content fail authentication", () => {
  const original = encrypted();
  assert.throws(() => decryptSnapshot(original, "this-is-a-wrong-passphrase"), /authentication failed/i);
  const edited = JSON.parse(original);
  const letters = edited.ciphertext;
  edited.ciphertext = (letters[0] === "A" ? "B" : "A") + letters.slice(1);
  assert.throws(() => decryptSnapshot(JSON.stringify(edited), passphrase), /authentication failed/i);
  const changedTag = JSON.parse(original);
  changedTag.cipher.tag = "AAAAAAAAAAAAAAAAAAAAAA==";
  assert.throws(() => decryptSnapshot(JSON.stringify(changedTag), passphrase), /authentication failed/i);
});

test("invalid schema, duplicate record IDs, broken relationships, oversized inputs rejected", () => {
  assert.throws(() => validateStore({ version: 2, relationships: [] }), /Unsupported/);
  const duplicate = structuredClone(fixture);
  duplicate.moments.push({ ...duplicate.moments[0] });
  assert.throws(() => validateStore(duplicate), /duplicate record/);
  const orphan = structuredClone(fixture);
  orphan.connectionJourneys[0].relationshipId = restoreOwner;
  assert.throws(() => validateStore(orphan), /missing relationship/);
  assert.throws(() => encryptSnapshot(snapshot({ sourceProjectUrl: "https://evil.test" }), passphrase), /Invalid source/);
  const malformed = JSON.parse(encrypted());
  malformed.kdf.N = 64;
  assert.throws(() => decryptSnapshot(JSON.stringify(malformed), passphrase), /modified backup format/);
  assert.throws(() => decryptSnapshot("x".repeat(33 * 1024 * 1024), passphrase), /oversized backup/);
});

function fakeSupabase() {
  const projects = new Map([
    [sourceProjectUrl, new Map([[sourceOwner, { revision: 2, document: structuredClone(fixture) }]])],
    [destProjectUrl, new Map()],
  ]);
  const requests = [];
  const send = async (url, init) => {
    const endpoint = url.split("/rest/v1/rpc/")[0];
    const name = url.split("/rest/v1/rpc/")[1];
    const body = JSON.parse(init.body);
    requests.push({ endpoint, name, body });
    const store = projects.get(endpoint);
    if (!store) return new Response(JSON.stringify({ code: "404" }), { status: 404 });
    if (name === "ra_store_read") {
      return new Response(JSON.stringify(store.get(body.p_owner_id) ?? null), { status: 200 });
    }
    if (name === "ra_store_write") {
      if (store.has(body.p_owner_id)) {
        return new Response(JSON.stringify({ code: "23505" }), { status: 409 });
      }
      if (body.p_expected_revision !== -1) {
        return new Response(JSON.stringify({ code: "40001" }), { status: 409 });
      }
      store.set(body.p_owner_id, { revision: 0, document: structuredClone(body.p_document) });
      return new Response("0", { status: 200 });
    }
    return new Response(JSON.stringify({ code: "404" }), { status: 404 });
  };
  return { projects, requests, send };
}

test("separate-project restore re-reads and verifies exact source records", async () => {
  const server = fakeSupabase();
  const original = await readRemoteSnapshot({ base: sourceProjectUrl, key: "sb_secret_fictional" }, sourceOwner, server.send);
  const backup = decryptSnapshot(encryptSnapshot(original, passphrase), passphrase);
  const restored = await restoreToEmptyDataset({ base: destProjectUrl, key: "sb_secret_fictional" },
    restoreOwner, backup, server.send);
  assert.deepEqual(restored, { ownerId: restoreOwner, sourceRevision: 2, verified: true });
  assert.deepEqual(server.projects.get(destProjectUrl).get(restoreOwner).document, fixture);
  assert.equal(server.projects.get(destProjectUrl).get(restoreOwner).revision, 0);
  assert.equal(server.projects.get(sourceProjectUrl).get(sourceOwner).revision, 2);
  assert.equal(server.requests.filter((x) => x.name === "ra_store_write").length, 1);
  await assert.rejects(
    restoreToEmptyDataset({ base: destProjectUrl, key: "sb_secret_fictional" }, restoreOwner, backup, server.send),
    /Refusing to overwrite/
  );
});

test("refuses same-project recovery and same owner ID before any writes", async () => {
  const server = fakeSupabase();
  const backup = decryptSnapshot(encrypted(), passphrase);
  await assert.rejects(
    restoreToEmptyDataset({ base: sourceProjectUrl, key: "sb_secret_fictional" }, restoreOwner, backup, server.send),
    /different Supabase project/
  );
  await assert.rejects(
    restoreToEmptyDataset({ base: destProjectUrl, key: "sb_secret_fictional" }, sourceOwner, backup, server.send),
    /distinct.*dataset UUID/
  );
  assert.equal(server.requests.length, 0);
});

test("encrypted backup file is private and never silently overwritten", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ra-recovery-test-"));
  const path = join(dir, "test-backup.raenc");
  try {
    const data = encrypted();
    assert.equal(await writeNewPrivateFile(path, data, passphrase), path);
    assert.equal(await readFile(path, "utf8"), data);
    assert.equal((await stat(path)).mode & 0o777, 0o600);
    await assert.rejects(writeNewPrivateFile(path, encrypted({ revision: 3 }), passphrase), /nothing was overwritten/);
    assert.equal(await readFile(path, "utf8"), data);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("canonical base64, audit-sized ciphertext and both v1 size limits", () => {
  const doc = { version: 1, relationships: [], captures: Array.from({length: 1024}, () =>
    ({...fixture.captures[0], id: randomUUID(), contextRelationshipId: null, people: [], note: ""})) };
  const noteBytes = 4_445_266 - Buffer.byteLength(JSON.stringify(doc));
  for (const capture of doc.captures) capture.note = "F".repeat(Math.floor(noteBytes / doc.captures.length));
  doc.captures[0].note += "F".repeat(noteBytes % doc.captures.length);
  assert.equal(Buffer.byteLength(JSON.stringify(doc)), 4_445_266);
  const source = {document:doc, sourceProjectUrl:"https://source.supabase.co"};
  let encoded = encrypted(source);
  assert.equal(encoded.length, 5_927_635);
  assert.deepEqual(decryptSnapshot(encoded, passphrase).document, doc);
  const bytes = Buffer.from(JSON.parse(encoded).ciphertext, "base64").length;
  // Use an unknown field to reach the exact authenticated cleartext ceiling.
  doc.padding = "";
  doc.padding = "F".repeat(MAX_DOCUMENT_BYTES - bytes - ',"padding":""'.length);
  encoded = encrypted(source);
  assert.equal(Buffer.from(JSON.parse(encoded).ciphertext, "base64").length, MAX_DOCUMENT_BYTES);
  assert.equal(decryptSnapshot(encoded.padEnd(MAX_FILE_BYTES), passphrase).documentSha256, documentDigest(doc));
  doc.padding += "x";
  assert.throws(() => encrypted(source), /supported size/);
  assert.throws(() => decryptSnapshot(encoded.padEnd(MAX_FILE_BYTES + 1), passphrase), /oversized/);

  const small = JSON.parse(encrypted());
  for (const text of ["A", "====", "AA=A", "AB==", "AAA_", "AAA-", "A A=", "AAA\n", "AA==AA==", ""]) {
    assert.throws(() => decryptSnapshot(JSON.stringify({...small, ciphertext: text}), passphrase), /Malformed/);
  }
  for (const salt of ["AA==", small.kdf.salt + "AAAA"]) {
    assert.throws(() => decryptSnapshot(JSON.stringify({...small, kdf:{...small.kdf,salt}}), passphrase), /Malformed/);
  }
});

test("unverified bytes never acquire a final archive name", async () => {
  const folder = await mkdtemp(join(tmpdir(), "ra-verify-write-"));
  try {
    const target = join(folder, "new.raenc");
    await assert.rejects(writeNewPrivateFile(target, encrypted(), passphrase + "wrong"), /authentication/);
    await assert.rejects(writeNewPrivateFile(target, "{", passphrase), /Invalid backup JSON/);
    assert.deepEqual(await readdir(folder), []);
  } finally { await rm(folder, { recursive:true, force:true }); }
});

test("backup source follows the active backend, owner and purpose", async () => {
  const env = { NODE_ENV:"test", RA_STORAGE_BACKEND:"supabase", RA_SUPABASE_URL:"https://fictional.supabase.co",
    RA_SUPABASE_SECRET_KEY:"sb_secret_fixture", RA_DB_OWNER_ID:sourceOwner };
  const folder = await mkdtemp(join(tmpdir(), "ra-source-"));
  const previous = process.cwd();
  const calls = [];
  const remote = {version:1, relationships:[], fictionalDataset:"remote"};
  const send = async (url, init) => {
    calls.push([url, JSON.parse(init.body).p_owner_id]);
    return Response.json({revision:4,document:remote});
  };
  try {
    process.chdir(folder);
    await mkdir(".data");
    const local = JSON.stringify({...remote, fictionalDataset:"local"});
    await writeFile(".data/relationships.json", local);
    for (const override of [{RA_STORAGE_BACKEND:"json"}, {RA_STORAGE_BACKEND:undefined}, {RA_STORAGE_BACKEND:"other"},
      {RA_DB_OWNER_ID:""}, {RA_SUPABASE_URL:"bad"}, {RA_DB_OWNER_ID:"invalid"}, {RA_SUPABASE_SECRET_KEY:""},
      {RA_DATASET_MODE:"personal", RA_PERSONAL_DATA_ENABLED:"yes"}]) {
      await assert.rejects(selectedBackupSnapshot({...env,...override}, send));
    }
    assert.equal(calls.length, 0);
    assert.deepEqual((await selectedBackupSnapshot(env,send)).document, remote);
    assert.deepEqual(calls, [[env.RA_SUPABASE_URL + "/rest/v1/rpc/ra_store_read", sourceOwner]]);
    await assert.rejects(selectedBackupSnapshot(env, async () => Response.json({
      revision:4,document:{...remote,raDatasetPurpose:"personal"}})), /different or unverified/);
    await assert.rejects(selectedBackupSnapshot(env, async () => {throw Error();}), /failed/);
    const privateEnv = {...env, RA_DATASET_MODE:"personal", RA_PERSONAL_DATA_ENABLED:"yes",
      RA_PERSONAL_DB_OWNER_ID:restoreOwner, RA_PERSONAL_SUPABASE_URL:"https://example.supabase.co",
      RA_PERSONAL_SUPABASE_SECRET_KEY:"sb_secret_personal_fixture"};
    await writeFile(".data/local-evaluation.used", JSON.stringify({ticket:"synthetic-spent-ticket"}), {mode:0o600});
    const personal = await selectedBackupSnapshot(privateEnv, async (url, init) => {
      assert.equal(url,privateEnv.RA_PERSONAL_SUPABASE_URL + "/rest/v1/rpc/ra_store_read");
      assert.equal(init.headers.apikey,privateEnv.RA_PERSONAL_SUPABASE_SECRET_KEY);
      assert.equal(JSON.parse(init.body).p_owner_id,restoreOwner);
      return Response.json({revision:1, document:{...remote,raDatasetPurpose:"personal"}});
    });
    assert.equal(personal.ownerId, restoreOwner);
    assert.equal(personal.document.raDatasetPurpose,"personal");
    const recovered = decryptSnapshot(encryptSnapshot(personal,passphrase),passphrase);
    assert.deepEqual(recovered.document,{...remote,raDatasetPurpose:"personal"});
    assert.ok(!JSON.stringify(recovered).includes("synthetic-spent-ticket"));
    assert.equal(await readFile(".data/relationships.json","utf8"), local);
  } finally { process.chdir(previous); await rm(folder,{recursive:true,force:true}); }
});

test("SQL and active provenance failures reject before contacting a destination", async () => {
  const mutations = [
    d => {delete d.relationships[0].personLabel;}, d => {d.relationships[0].personLabel = "  ";},
    d => {d.relationships[0].durableFacts[0].sourceIds = ["other-person-source"];},
    d => {d.roleAcceptances[0].matches[0].sourceId = "missing";},
    d => {d.relationships[0].actionableMemoryFeedback[0].completionEvidence = {sourceId:"missing", observedAt:"2026-11-23"};},
    d => {d.captures[0].contextRelationshipId = restoreOwner;},
    d => {d.relationships[0].sources[0].id = "capture:" + restoreOwner;},
    d => {d.moments[0].id = "ABBBBBBB-bbbb-4bbb-8bbb-bbbbbbbbbbbb";},
    d => {d.roleAcceptances[0].id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
      d.roleAcceptances.push({...d.roleAcceptances[0],id:d.roleAcceptances[0].id.toUpperCase()});},
    d => {d.future = "cannot store \u0000";}, d => {d.moments = null;},
  ];
  for (const mutate of mutations) {
    const d = structuredClone(fixture);
    mutate(d);
    const server = fakeSupabase();
    await assert.rejects(restoreToEmptyDataset({base:destProjectUrl}, restoreOwner,
      {sourceProjectUrl,sourceOwnerId:sourceOwner,document:d,documentSha256:"invalid"},server.send));
    assert.throws(() => documentDigest(d));
    assert.equal(server.requests.length, 0);
  }
  const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
  await assert.rejects(restoreToEmptyDataset({base:destProjectUrl}, owner.toUpperCase(),
    {sourceOwnerId:owner,sourceProjectUrl,document:fixture}), /distinct/);
});

test("SQL-valid records with unusable nested data fail before any destination request", async () => {
  const target = {base:destProjectUrl};
  async function rejects(document, error) {
    const server = fakeSupabase();
    assert.throws(() => validateStore(document), error);
    await assert.rejects(restoreToEmptyDataset(target, restoreOwner, {
      sourceProjectUrl, sourceOwnerId:sourceOwner, document, documentSha256:"unused",
    }, server.send), error);
    assert.equal(server.requests.length, 0);
  }

  await rejects({version:1, relationships:[{id:personId, personLabel:"Fictional Casey"}]}, /sources/);
  const missing = [
    ...["sources", "durableFacts", "openLoops", "activeThreads", "stewardshipOpportunities",
      "reasonsToEngage", "tags", "unknowns", "history.evidenceIds", "durableFacts.0.sourceIds",
      "actionableMemoryFeedback.0.sourceIds"].map(key => "relationships.0." + key),
    ...["people", "people.0.facts", "people.0.candidateIds", "otherPeople", "sharedDetails",
      "commitments"].map(key => "captures.0." + key),
    "connectionJourneys.0.events", "connectionJourneys.0.basisSourceIds", "roleAcceptances.0.matches",
  ];
  for (const path of missing) {
    const document = structuredClone(fixture);
    const parts = path.split(".");
    const key = parts.pop();
    const parent = parts.reduce((record, part) => record[part], document);
    delete parent[key];
    await rejects(document, new RegExp(key));
  }
  for (const [corrupt, error] of [
    [d => {d.relationships[0].history = null;}, /record shape/],
    [d => {d.relationships[0].sources = {};}, /sources/],
    [d => {d.relationships[0].sources[0].ownerObservations = [null];}, /record shape/],
    [d => {d.relationships[0].identities = null;}, /identities/],
    [d => {d.relationships[0].openLoops[0].commitment = {};}, /commitment/],
    [d => {d.relationships[0].sources[0].gmailImport = {providerKey:"key", mailboxAddress:"", messageId:"id",
      threadId:"thread", observedInstant:"", importedAt:"", direction:"sent", contactAddress:""};}, /deferredFacts/],
    [d => {d.captures[0].people[0].facts = [null];}, /record shape/],
    [d => {d.captures[0].householdDetails = [{}];}, /householdDetails/],
    [d => {d.captures[0].connections = null;}, /connections/],
    [d => {d.connectionJourneys[0].events = [{}];}, /field/],
    [d => {delete d.moments[0].description;}, /description/],
  ]) {
    const document = structuredClone(fixture);
    corrupt(document);
    await rejects(document, error);
  }
});

test("offline verification rejects an authentic ID-and-label-only archive from the reviewed writer", async () => {
  const bytes = await readFile("fixtures/recovery/id-and-label-only-v1.json");
  assert.throws(() => decryptSnapshot(bytes, "synthetic-ci-only-not-a-user-recovery-passphrase"), /sources/);
});

test("a legacy manifest authenticates omissions before SQL defaults are materialized", async () => {
  const original = {version:1, relationships:[], future:["original"]};
  const backup = decryptSnapshot(encrypted({document:original}), passphrase);
  const server = fakeSupabase();
  await restoreToEmptyDataset({base:destProjectUrl},restoreOwner,backup,server.send);
  assert.deepEqual(backup.document,original);
  assert.deepEqual(server.projects.get(destProjectUrl).get(restoreOwner).document, sqlRestoreDocument(original));
  assert.equal(Object.hasOwn(sqlRestoreDocument(original),"roleAcceptances"),false);
});

test("lost restore acknowledgement or bad readback never retries a write or reports success", async () => {
  for (const failure of ["lost","mismatch","malformed"]) {
    const server = fakeSupabase();
    const backup = decryptSnapshot(encrypted(), passphrase);
    let wrote = false;
    const send = async (url,init) => {
      const response = await server.send(url,init);
      if (url.endsWith("ra_store_write")) {
        wrote = true;
        if (failure === "lost") throw Error();
      } else if (wrote) return Response.json({revision:0,document:failure === "malformed" ? null : {version:1,relationships:[]}});
      return response;
    };
    await assert.rejects(restoreToEmptyDataset({base:destProjectUrl},restoreOwner,backup,send), /unconfirmed|no backup or restore was confirmed/i);
    assert.equal(server.requests.filter(r=>r.name==="ra_store_write").length,1);
    await assert.rejects(restoreToEmptyDataset({base:destProjectUrl},restoreOwner,backup,server.send), /overwrite/);
  }
});

test("private CLI prompts, fast input, signal restoration and interrupted publication on a real PTY", () => {
  execFileSync("python3", ["-B","scripts/test/recovery_terminal.py",process.execPath], { timeout: 60_000 });
});

test("archived bytes from the pre-108 and integrated v1 writers remain readable", async () => {
  const digests = {
    "pre-108":"79f4abc459b3f836488391989459b82ee1156912f751cb86844a137a9835df49",
    "integrated-108":"4f13d5c3d728d9300e5e3f7fb439d3b637a8f66846d6003d4a1bca114b6af991",
  };
  for (const [generation,digest] of Object.entries(digests)) {
    const bytes = await readFile("fixtures/recovery/" + generation + "-v1.json");
    const manifest = decryptSnapshot(bytes, "synthetic-ci-only-not-a-user-recovery-passphrase");
    assert.equal(manifest.documentSha256,digest);
    assert.equal(documentDigest(manifest.document),digest);
  }
});

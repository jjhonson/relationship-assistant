#!/usr/bin/env node
/**
 * Disposable two-instance PostgreSQL recovery drill. Synthetic data only.
 * Each port belongs to a different fresh postgres:17 service container.
 * The test does not connect to the user's Supabase project or use secrets.
 */
import { fixture, personId } from "./test/recovery-document.mjs";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { createServer } from "vite";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AppRouterContext } from "next/dist/shared/lib/app-router-context.shared-runtime.js";
import { decryptSnapshot, documentDigest, encryptSnapshot, sqlRestoreDocument } from "./recovery-crypto.mjs";
import { restoreIntoDisposablePostgres, restoreToEmptyDataset, writeNewPrivateFile } from "./relationship-recovery.mjs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const sourcePort = 5432;
const targetPort = 5433;
const sourceOwner = "11111111-1111-4111-8111-111111111111";
const recoveryOwner = "22222222-2222-4222-8222-222222222222";
const brokenOwner = "99999999-9999-4999-8999-999999999999";
const passphrase = "synthetic-ci-only-not-a-user-recovery-passphrase";

function psql(port, extraArgs, input) {
  const args = ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1",
    "-p", String(port), "-U", "postgres", "-d", "postgres", ...extraArgs];
  return execFileSync("psql", args, {
    input, encoding: "utf8", maxBuffer: 48 * 1024 * 1024,
    env: { ...process.env, PGPASSWORD: process.env.POSTGRES_TEST_PASSWORD ?? "ci-fixture-only" },
    stdio: ["pipe", "pipe", "pipe"], timeout: 60_000,
  }).trim();
}
function sql(port, statement) {
  return psql(port, [], statement);
}
function sqlJson(value) {
  // The only values passed here are deliberately constructed synthetic test data.
  return "'" + JSON.stringify(value).replaceAll("'", "''") + "'::jsonb";
}
function read(port, owner) {
  const raw = sql(port, "set role service_role; select public.ra_store_read('" + owner + "'::uuid);");
  return raw ? JSON.parse(raw) : null;
}
function write(port, owner, expectedRevision, document) {
  return Number(sql(port, "set role service_role; select public.ra_store_write('" + owner +
    "'::uuid, " + expectedRevision + ", " + sqlJson(document) + ");"));
}
function initialize(port) {
  sql(port, "create role anon; create role authenticated; create role service_role bypassrls;");
  psql(port, ["-f", "supabase/migrations/20261124235124_relationship_agent_private_json_v1_bridge.sql"]);
  psql(port, ["-f", "supabase/migrations/20261125154752_relationship_agent_atomic_server_gateway.sql"]);
}

test("encrypted export restores into a different fresh PostgreSQL instance", () => {
  initialize(sourcePort);
  initialize(targetPort);

  const deny = sql(targetPort, "select " +
    "has_function_privilege('anon','public.ra_store_read(uuid)','EXECUTE')," +
    "has_function_privilege('authenticated','public.ra_store_write(uuid,bigint,jsonb)','EXECUTE')," +
    "has_table_privilege('anon','ra_private.relationships','SELECT')," +
    "has_table_privilege('service_role','ra_private.relationships','SELECT');");
  assert.equal(deny, "f|f|f|t", "non-server roles must not read or write");

  // The original lives in the first PostgreSQL server, not a namespace on the destination.
  assert.equal(write(sourcePort, sourceOwner, -1, fixture), 0);
  const source = read(sourcePort, sourceOwner);
  assert.ok(source);
  assert.equal(source.revision, 0);
  assert.equal(documentDigest(source.document), documentDigest(fixture));

  const encrypted = encryptSnapshot({
    ownerId: sourceOwner, revision: source.revision, document: source.document,
    sourceProjectUrl: "https://fictional-original.supabase.co",
  }, passphrase);
  assert.ok(!encrypted.includes("Fictional Judy"));
  assert.ok(!encrypted.includes(personId));
  assert.throws(() => decryptSnapshot(encrypted, "incorrect-synthetic-passphrase"),
    /authentication failed/i);
  const tampered = JSON.parse(encrypted);
  tampered.ciphertext = (tampered.ciphertext[0] === "A" ? "B" : "A") +
    tampered.ciphertext.slice(1);
  assert.throws(() => decryptSnapshot(JSON.stringify(tampered), passphrase),
    /authentication failed/i);
  assert.equal(read(targetPort, recoveryOwner), null,
    "failed decrypt must not create a destination");

  const recovered = decryptSnapshot(encrypted, passphrase);
  assert.equal(recovered.revision, 0);
  assert.equal(recovered.sourceOwnerId, sourceOwner);
  assert.equal(recovered.documentSha256, documentDigest(fixture));
  assert.equal(write(targetPort, recoveryOwner, -1, recovered.document), 0);

  const destination = read(targetPort, recoveryOwner);
  assert.ok(destination);
  assert.equal(destination.revision, 0);
  assert.equal(documentDigest(destination.document), documentDigest(fixture));
  assert.deepEqual(destination.document, source.document,
    "every ID, source, correction, collection and unknown field must survive");

  assert.throws(() => write(targetPort, recoveryOwner, -1, fixture),
    /duplicate|already exists/i, "occupied destination must refuse overwrite");
  assert.equal(documentDigest(read(targetPort, recoveryOwner).document), documentDigest(fixture));
  const orphan = structuredClone(fixture);
  orphan.connectionJourneys[0].relationshipId = brokenOwner;
  assert.throws(() => write(targetPort, brokenOwner, -1, orphan),
    /foreign key|violates/i, "corrupt references must roll back");
  assert.equal(read(targetPort, brokenOwner), null,
    "invalid restoration must not leave a partial dataset");
  assert.deepEqual(read(sourcePort, sourceOwner).document, source.document,
    "source remains unchanged after all recovery operations");
});


test("SQL accepts the ID-and-label record that application recovery must reject", async () => {
  const owner = randomUUID();
  const targetId = randomUUID();
  const document = {version:1, relationships:[{id:personId, personLabel:"Fictional Casey"}],
    captures:[], moments:[], connectionJourneys:[]};
  assert.equal(write(sourcePort, owner, -1, document), 0);
  assert.deepEqual(read(sourcePort, owner).document, document);
  let requests = 0;
  await assert.rejects(restoreToEmptyDataset({base:"https://example.supabase.co"}, targetId, {
    sourceProjectUrl:"https://fictional-original.supabase.co", sourceOwnerId:owner, document,
  }, () => { requests++; throw Error("Unexpected destination request"); }), /sources/);
  assert.equal(requests, 0);
  assert.equal(read(targetPort, targetId), null);
});

test("private-file recovery path restores an actual encrypted fixture file in isolated Docker", async () => {
  const folder = await mkdtemp(join(tmpdir(), "ra-recovery-fixture-"));
  try {
    const backup = encryptSnapshot({
      ownerId: sourceOwner, revision: 9, document: fixture,
      sourceProjectUrl: "https://fictional-original.supabase.co",
    }, passphrase);
    const file = await writeNewPrivateFile(join(folder, "synthetic.raenc"), backup, passphrase);
    const downloaded = await readFile(file);
    assert.throws(() => decryptSnapshot(downloaded, "incorrect-synthetic-passphrase"),
      /authentication failed/i);
    const verified = await restoreIntoDisposablePostgres(decryptSnapshot(downloaded, passphrase));
    assert.deepEqual(verified, {
      verified: true, sourceRevision: 9, documentSha256: documentDigest(fixture),
    });
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
});

test("historical v1 archives and a growing integrated dataset survive SQL restore and application reads and edits", async (t) => {
  t.mock.timers.enable({apis:["Date"], now:new Date("2026-12-01T12:00:00Z")});
  const app = await createServer({configFile:false, appType:"custom",
    resolve:{alias:{"server-only":resolve("src/lib/test/noop-server-only.ts"), "@":resolve("src")}},
    server:{middlewareMode:true, hmr:false, watch:null, ws:false}});
  const store = await app.ssrLoadModule("/src/lib/relationship-store.ts");
  const domain = await app.ssrLoadModule("/src/lib/relationship-record.ts");
  const base = "https://example.supabase.co";
  const originalFetch = globalThis.fetch;
  const env = {RA_STORAGE_BACKEND:"supabase", RA_DATASET_MODE:"fictional", RA_SUPABASE_URL:base,
    RA_SUPABASE_SECRET_KEY:"sb_secret_synthetic_fixture", NODE_ENV:"test"};
  const previousEnv = { ...process.env };
  // Each page goes through the real store adapter and the independent target's
  // migrated SQL gateway. Only the network transport and client router are substituted.
  function selectRestoredOwner(owner) {
    process.env.RA_DB_OWNER_ID = owner;
    globalThis.fetch = async (url, init) => {
      const body = JSON.parse(init.body);
      assert.equal(body.p_owner_id, owner);
      if (url === base + "/rest/v1/rpc/ra_store_read") return Response.json(read(targetPort, owner));
      assert.equal(url, base + "/rest/v1/rpc/ra_store_write");
      return Response.json(write(targetPort, owner, body.p_expected_revision, body.p_document));
    };
    return globalThis.fetch;
  }

  async function renderPage(path, id, query={}) {
    const {default: page} = await app.ssrLoadModule("/src/app/" + path + "page.tsx");
    const tree = await page({params:Promise.resolve({id,token:id}), searchParams:Promise.resolve(query)});
    return renderToStaticMarkup(createElement(AppRouterContext.Provider, {value:{}}, tree));
  }
  try {
    Object.assign(process.env, env);
    // The first SQL drill restored this interpreted capture with the original
    // capture collections and a person without the later identity/label lists.
    selectRestoredOwner(recoveryOwner);
    const home = await renderPage("");
    assert.ok(home.includes(fixture.relationships[0].openLoops[0].commitment));
    const opportunity=home.match(/href="\/home\/opportunity\/([a-f0-9]{64})"/);
    assert.ok(opportunity);
    const detail=await renderPage("home/opportunity/[token]/",opportunity[1]);
    assert.ok(detail.includes(fixture.relationships[0].openLoops[0].commitment));
    assert.ok(detail.includes('href="/relationships/'+personId+'"'));
    const personPage = await renderPage("relationships/[id]/", personId);
    assert.ok(personPage.includes(fixture.relationships[0].durableFacts[0].value));
    const granolaSource=fixture.relationships[0].sources.find(s=>s.granola);
    const evidence=await renderPage("relationships/[id]/",personId,{evidence:granolaSource.id});
    assert.ok(evidence.includes("Original passage unavailable for this connection."));
    const interpreted = fixture.captures[0];
    const capturePage = await renderPage("captures/[id]/", interpreted.id);
    assert.ok(capturePage.includes(interpreted.note));
    assert.ok(capturePage.includes(interpreted.sharedDetails[0]));
    assert.ok(capturePage.includes('href="/relationships/' + personId + '"'));
    assert.deepEqual(read(targetPort, recoveryOwner), {revision:0, document:fixture});

    // Exercise the restored local source without a provider key, then edit through the ordinary app.
    const review=await store.reviewGranolaRemoval(personId,granolaSource.id);
    assert.ok(review.review.removed.includes("Studio craft · glazing ceramics"));
    await store.removeGranolaSource(personId,granolaSource.id,review.version,()=>{});
    const afterRemoval=await store.getRelationship(personId);
    assert.ok(afterRemoval.durableFacts.some(f=>f.value===fixture.relationships[0].durableFacts[0].value));
    assert.equal(afterRemoval.lastInteractionAt,fixture.relationships[0].lastInteractionAt);
    const removedSnapshot=read(targetPort,recoveryOwner);
    assert.equal(removedSnapshot.revision,1);
    assert.doesNotMatch(JSON.stringify(removedSnapshot.document),/glazing ceramics|not_fictional00001/i);
    assert.ok(!(await renderPage("relationships/[id]/",personId,{evidence:granolaSource.id})).includes("Review local removal"));
    assert.ok(await store.editRelationshipField(personId,"intention",domain.relationshipEditBasis(afterRemoval,"intention"),
      current=>domain.replaceRelationshipIntention(current,"Stay Close","Visit the fictional club")));
    assert.equal((await store.getRelationship(personId)).intention.desiredOutcome,"Visit the fictional club");
    assert.deepEqual(read(sourcePort,sourceOwner).document,fixture);

    for (const generation of ["pre-108", "integrated-108", "larger-integrated"]) {
      const large = generation === "larger-integrated";
      const file = large ? "integrated-108" : generation;
      let archive = decryptSnapshot(await readFile("fixtures/recovery/" + file + "-v1.json"), passphrase);
      const sourceId = randomUUID();
      const targetId = randomUUID();
      if (large) {
        const template = archive.document.captures[0];
        const document = structuredClone(archive.document);
        const legacyReceipt={...granolaSource.granola,relationshipId:document.relationships[0].id,spans:[]};
        delete legacyReceipt.observations;
        document.relationships[0].sources.push({...granolaSource,granola:legacyReceipt});
        for (let i = 0; i < 2048; i++) document.captures.push({...template, id:randomUUID(),
          requestId:randomUUID(), note:"Fictional recollection ".repeat(180) + i});
        write(sourcePort, sourceId, -1, document);
        const source = read(sourcePort, sourceId);
        const encoded = encryptSnapshot({document:source.document, revision:source.revision,
          ownerId:sourceId, sourceProjectUrl:archive.sourceProjectUrl}, passphrase);
        assert.ok(encoded.length > 10 * 1024 * 1024);
        archive = decryptSnapshot(encoded, passphrase);
      }
      const gateway = selectRestoredOwner(targetId);
      const expected = sqlRestoreDocument(archive.document);
      const target = {base,key:env.RA_SUPABASE_SECRET_KEY};
      const restored = await restoreToEmptyDataset(target,targetId,archive,gateway);
      assert.equal(restored.verified,true);
      const recovered = read(targetPort,targetId);
      assert.equal(documentDigest(recovered.document),documentDigest(expected));
      assert.deepEqual(recovered.document,expected);
      await assert.rejects(restoreToEmptyDataset(target,targetId,archive,gateway), /overwrite/);
      const person = (await store.listRelationships())[0];
      assert.ok(person);
      if (!large) {
        assert.ok((await renderPage("")).includes("Worth your attention"));
        assert.ok((await renderPage("relationships/[id]/", person.id)).includes(person.personLabel));
        if (expected.captures.length) {
          const pending = expected.captures[0];
          const page = await renderPage("captures/[id]/", pending.id);
          assert.ok(page.includes(pending.note));
          assert.ok(page.includes("Remembered."));
          assert.ok(page.includes("Interpretation and source"));
          assert.ok(page.includes("No relationship interpretation has been applied."));
        }
      }
      if (generation !== "pre-108") {
        const [event] = await store.listRoleUpdates();
        assert.ok(event.matches[0].dismissal);
        assert.equal(event.requests.length,2);
        assert.ok((await store.listPersonalMoments())[0].requestId);
        assert.ok(expected.roleAcceptances.some(e => e.retracted));
        assert.ok(expected.relationships.some(p => p.sources.some(s => s.ownerObservations?.length)));
        assert.ok(expected.relationships.some(p => p.actionableMemoryFeedback.some(f => f.disposition === "Outcome unknown after source removal")));
      }
      const saved = await store.editRelationshipField(person.id,"intention",domain.relationshipEditBasis(person,"intention"),
        current => domain.replaceRelationshipIntention(current,"Stay Close","Trade fictional reading notes"));
      assert.equal(saved,true);
      const after = read(targetPort,targetId);
      const edited = await store.getRelationship(person.id);
      assert.equal(edited.intention.desiredOutcome,"Trade fictional reading notes");
      const expectedAfterEdit = {...expected, relationships: expected.relationships.map(record =>
        record.id === person.id ? {...record,intention:edited.intention,updatedAt:edited.updatedAt} : record)};
      assert.deepEqual(after.document,expectedAfterEdit, "editing one field must preserve all restored content");
      assert.throws(() => write(targetPort,targetId,0,recovered.document), /changed|conflict/i);
      assert.equal(documentDigest(read(targetPort,targetId).document), documentDigest(after.document));
      assert.equal(read(targetPort,archive.sourceOwnerId),null);
      if (large) assert.deepEqual(read(sourcePort,sourceId).document, archive.document);
      assert.equal(read(sourcePort,targetId),null);
    }
  } finally {
    globalThis.fetch = originalFetch;
    for (const key of [...Object.keys(env), "RA_DB_OWNER_ID"]) {
      if (previousEnv[key] === undefined) delete process.env[key];
      else process.env[key] = previousEnv[key];
    }
    await app.close();
  }
});

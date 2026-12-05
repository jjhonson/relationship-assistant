#!/usr/bin/env node
/**
 * Explicit, server-side export / inspect / restore for a private dataset.
 * Does not use browser keys or Supabase CLI and never changes application mode.
 * Backups are not independent until the encrypted file leaves the Codespace.
 */
import { link, mkdtemp, open, readFile, rmdir, unlink } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { constants } from "node:fs";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { pathToFileURL } from "node:url";
import { decryptSnapshot, documentDigest, encryptSnapshot, isUuid, MAX_FILE_BYTES, sqlRestoreDocument } from "./recovery-crypto.mjs";
import { assertDatasetPurpose, resolveDatasetProfile } from "./dataset-profile.mjs";

function endpoint(url, secret) {
  if (typeof url !== "string" || typeof secret !== "string" ||
      !/^sb_secret_[A-Za-z0-9_-]+$/.test(secret)) {
    throw new Error("A private Supabase project URL and server-only secret key are required.");
  }
  let parsed;
  try { parsed = new URL(url); } catch { throw new Error("Invalid private Supabase project address."); }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password ||
      parsed.pathname !== "/" || parsed.port || parsed.search || parsed.hash ||
      !/^[a-z0-9-]+\.supabase\.co$/.test(parsed.hostname)) {
    throw new Error("Invalid private Supabase project address.");
  }
  return { base: parsed.origin, key: secret };
}

export async function rpc(config, name, input, send = fetch) {
  if (!["ra_store_read", "ra_store_write"].includes(name)) throw new Error("Unsupported storage operation.");
  let response;
  try {
    response = await send(config.base + "/rest/v1/rpc/" + name, {
      method: "POST", cache: "no-store",
      headers: { apikey: config.key, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(input),
    });
  } catch {
    throw new Error("Database request failed. No backup or restore was confirmed.");
  }
  if (!response.ok) {
    let code = "";
    try { code = (await response.json())?.code ?? ""; } catch { /* No provider error logging. */ }
    if (code === "23505" || code === "40001") {
      throw new Error("Restore refused: destination already exists or was changed.");
    }
    throw new Error("Database rejected the private storage request. No success was confirmed.");
  }
  try { return await response.json(); }
  catch { throw new Error("Database returned an invalid response. The operation is unconfirmed."); }
}

export async function readRemoteSnapshot(config, ownerId, send = fetch) {
  if (!isUuid(ownerId)) throw new Error("Invalid source dataset identifier.");
  const response = await rpc(config, "ra_store_read", { p_owner_id: ownerId }, send);
  if (!response) throw new Error("Source dataset does not exist; nothing to back up.");
  if (!Number.isSafeInteger(response.revision) || response.revision < 0 ||
      !response.document || response.document.version !== 1) {
    throw new Error("Source dataset response is invalid.");
  }
  // Validates supported collection shapes before backup.
  documentDigest(response.document);
  return { ownerId, sourceProjectUrl: config.base, revision: response.revision, document: response.document };
}

export async function restoreToEmptyDataset(config, targetOwnerId, backup, send = fetch) {
  if (new URL(config.base).origin === backup.sourceProjectUrl) {
    throw new Error("Independent recovery requires a different Supabase project.");
  }
  if (!isUuid(targetOwnerId) || targetOwnerId.toLowerCase() === backup.sourceOwnerId.toLowerCase()) {
    throw new Error("A distinct, valid destination dataset UUID is required.");
  }
  const digest = documentDigest(backup.document);
  if (digest !== backup.documentSha256) {
    throw new Error("Recovery snapshot failed integrity verification.");
  }
  const document = sqlRestoreDocument(backup.document);
  const expectedDigest = documentDigest(document);
  const present = await rpc(config, "ra_store_read", { p_owner_id: targetOwnerId }, send);
  if (present !== null) {
    throw new Error("Refusing to overwrite a non-empty recovery destination.");
  }
  const result = await rpc(config, "ra_store_write", {
    p_owner_id: targetOwnerId,
    p_expected_revision: -1,
    p_document: document,
  }, send);
  if (result !== 0) {
    throw new Error("Recovery write was not confirmed; inspect destination before retrying.");
  }
  try {
    const verified = await rpc(config, "ra_store_read", { p_owner_id: targetOwnerId }, send);
    if (!verified || verified.revision !== 0 || documentDigest(verified.document) !== expectedDigest) {
      throw new Error();
    }
  } catch {
    throw new Error("Recovery is unconfirmed after writing. Inspect the destination before using it or retrying.");
  }
  return { ownerId: targetOwnerId, sourceRevision: backup.revision, verified: true };
}

// Bound even a growing input before allocating or parsing its contents.
async function readArchive(path) {
  const file = await open(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    const info = await file.stat();
    if (!info.isFile() || info.size > MAX_FILE_BYTES) throw new Error("Invalid or oversized backup file.");
    const bytes = Buffer.alloc(info.size);
    let offset = 0;
    while (offset < bytes.length) {
      const part = await file.read(bytes, offset, bytes.length - offset);
      if (!part.bytesRead) throw new Error("Backup file changed while being read.");
      offset += part.bytesRead;
    }
    if ((await file.read(Buffer.alloc(1))).bytesRead) throw new Error("Backup file changed while being read.");
    return bytes;
  } finally {
    await file.close();
  }
}

export async function writeNewPrivateFile(path, contents, passphrase) {
  const target = resolve(path);
  const parent = dirname(target);
  const folder = await mkdtemp(join(parent, ".ra-backup-"));
  const temporary = join(folder, "archive");
  let ownsFile = false;
  try {
    const file = await open(temporary, "wx", 0o600);
    ownsFile = true;
    try {
      await file.writeFile(contents);
      await file.sync();
    } finally {
      await file.close();
    }
    const stored = await readArchive(temporary);
    if (!stored.equals(Buffer.from(contents))) throw new Error("Written backup differs from export.");
    decryptSnapshot(stored, passphrase);
    // link(2) publishes one already complete inode and atomically rejects EEXIST.
    try { await link(temporary, target); }
    catch (error) {
      if (error.code === "EEXIST") throw new Error("Backup file already exists; nothing was overwritten.");
      throw error;
    }
    const directory = await open(parent, "r");
    try { await directory.sync(); } finally { await directory.close(); }
    return target;
  } finally {
    if (ownsFile) await unlink(temporary);
    await rmdir(folder);
  }
}

async function hiddenPassphrase(label) {
  const input = process.stdin;
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error("Private interactive terminal required to enter a backup passphrase.");
  }
  const previous = Boolean(input.isRaw);
  const signals = ["SIGTERM", "SIGINT", "SIGHUP"];
  let value = "";
  let cancel, onData;
  try {
    input.setRawMode(true);
    return await new Promise((resolveInput, reject) => {
      cancel = () => reject(new Error("Private input cancelled."));
      onData = (data) => {
        for (const ch of String(data)) {
          if (ch === "\u0003" || ch === "\u0004") return cancel();
          if (ch === "\r" || ch === "\n") return resolveInput(value);
          if (ch === "\b" || ch === "\u007f") value = value.slice(0, -1);
          else if (ch >= " " && value.length < 1024) value += ch;
        }
      };
      input.setEncoding("utf8");
      input.on("data", onData);
      input.once("end", cancel);
      input.once("error", cancel);
      for (const signal of signals) process.once(signal, cancel);
      input.resume();
      process.stderr.write(label);
    });
  } finally {
    if (cancel) {
      for (const signal of signals) process.removeListener(signal, cancel);
      input.removeListener("end", cancel);
      input.removeListener("error", cancel);
      input.removeListener("data", onData);
    }
    input.pause();
    input.setRawMode(previous);
    process.stderr.write("\n");
  }
}

/**
 * Recover an authenticated snapshot in a brand-new, isolated local Docker
 * PostgreSQL server. Never consults application credentials or a live database.
 * The database uses tmpfs, no network or published ports, and no Docker logs.
 * Private JSON is supplied only via stdin; no content is printed on failure.
 */
export async function restoreIntoDisposablePostgres(snapshot) {
  if (!isUuid(snapshot.sourceOwnerId) ||
      documentDigest(snapshot.document) !== snapshot.documentSha256) {
    throw new Error("Recovery snapshot failed integrity verification.");
  }
  const document = sqlRestoreDocument(snapshot.document);
  const expectedDigest = documentDigest(document);
  const ownerId = randomUUID();
  const name = "ra-recovery-" + randomUUID();
  // Explicit local Unix socket: never honor a remote Docker context/host.
  const env = { ...process.env };
  delete env.DOCKER_HOST;
  delete env.DOCKER_CONTEXT;
  function docker(args, input, timeout = 60_000) {
    return spawnSync("docker", ["--host", "unix:///var/run/docker.sock", ...args], {
      env, input, encoding: "utf8", timeout, maxBuffer: 48 * 1024 * 1024,
      stdio: ["pipe", "pipe", "pipe"],
    });
  }
  function checked(result, label) {
    if (result.error || result.status !== 0) {
      throw new Error(label + " failed; no recovery success was confirmed.");
    }
    return result.stdout.trim();
  }
  if (docker(["info", "--format", "{{.ServerVersion}}"]).status !== 0) {
    throw new Error("A local Docker engine is unavailable. No database was created.");
  }
  const psql = (statement) => docker([
    "exec", "-i", containerId, "psql", "-X", "-qAt", "-v", "ON_ERROR_STOP=1",
    "-U", "postgres", "-d", "postgres",
  ], statement);
  const sql = (statement) => checked(psql(statement), "Disposable database operation");
  const read = () => JSON.parse(sql(
    "set role service_role; select coalesce(public.ra_store_read('" +
    ownerId + "'::uuid)::text, 'null');"
  ));
  const writeStatement = "set role service_role; select public.ra_store_write('" +
    ownerId + "'::uuid,-1,convert_from(decode('" +
    Buffer.from(JSON.stringify(document), "utf8").toString("base64") +
    "','base64'),'UTF8')::jsonb);";
  let containerId;
  let interrupted = false;
  const interrupt = () => { interrupted = true; };
  process.on("SIGINT", interrupt);
  process.on("SIGTERM", interrupt);
  try {
    containerId = checked(docker([
      "run", "--pull=never", "--detach", "--rm", "--name", name,
      "--network", "none", "--log-driver", "none",
      "--tmpfs", "/var/lib/postgresql/data:rw,size=512m",
      "--env", "POSTGRES_HOST_AUTH_METHOD=trust",
      "postgres:17", "-c", "log_statement=none", "-c", "log_min_error_statement=panic",
    ], undefined, 180_000), "Starting fresh PostgreSQL");
    if (!/^[a-f0-9]{64}$/.test(containerId)) {
      containerId = undefined;
      throw new Error("Disposable container identity is unconfirmed. Inspect " + name + ".");
    }
    let ready = false;
    for (let i = 0; i < 90 && !interrupted; i++) {
      if (docker(["exec", containerId, "pg_isready", "-h", "127.0.0.1", "-U", "postgres"],
        undefined, 5_000).status === 0) {
        ready = true;
        break;
      }
      await delay(1000);
    }
    if (interrupted) throw new Error("Recovery cancelled.");
    if (!ready) throw new Error("Fresh PostgreSQL did not become ready.");
    sql("create role anon; create role authenticated; create role service_role bypassrls;");
    for (const migration of [
      "20261124235124_relationship_agent_private_json_v1_bridge.sql",
      "20261125154752_relationship_agent_atomic_server_gateway.sql",
    ]) {
      sql(await readFile(new URL("../supabase/migrations/" + migration, import.meta.url), "utf8"));
    }
    const access = sql(
      "select has_function_privilege('anon','public.ra_store_read(uuid)','EXECUTE')," +
      "has_function_privilege('authenticated','public.ra_store_write(uuid,bigint,jsonb)','EXECUTE')," +
      "has_table_privilege('anon','ra_private.relationships','SELECT')," +
      "has_table_privilege('service_role','ra_private.relationships','SELECT');"
    );
    if (access !== "f|f|f|t" || read() !== null) {
      throw new Error("Fresh database access or empty-destination check failed.");
    }
    if (sql(writeStatement) !== "0") throw new Error("Recovery write was not confirmed.");
    const recovered = read();
    if (!recovered || recovered.revision !== 0 ||
        documentDigest(recovered.document) !== expectedDigest) {
      throw new Error("Recovery is unconfirmed. The restored document differs from the verified archive.");
    }
    // Require an occupied destination to reject a second create, and prove
    // that rejection did not modify any of the original recovered content.
    const duplicate = psql(writeStatement);
    if (duplicate.error || duplicate.status === 0 ||
        !/already exists|duplicate|changed/i.test(duplicate.stderr ?? "") ||
        documentDigest(read().document) !== expectedDigest) {
      throw new Error("Occupied-destination protection failed.");
    }
    if (interrupted) throw new Error("Recovery cancelled.");
    return { verified: true, sourceRevision: snapshot.revision, documentSha256: expectedDigest };
  } finally {
    process.removeListener("SIGINT", interrupt);
    process.removeListener("SIGTERM", interrupt);
    const removed = containerId && docker(["rm", "-f", "-v", containerId]);
    if (removed && (removed.error || (removed.status !== 0 &&
        !/no such container/i.test(removed.stderr ?? "")))) {
      throw new Error("Disposable database cleanup failed; inspect container " + name + ".");
    }
  }
}

function argsFor(command, list) {
  const allowed = command === "backup" ? ["--output"] :
    ["verify", "drill"].includes(command) ? ["--input"] :
    command === "restore" ? ["--input", "--target-owner"] : [];
  if (!allowed.length || list.length !== allowed.length * 2) {
    throw new Error("Usage: backup --output FILE | verify --input FILE | drill --input FILE | restore --input FILE --target-owner UUID");
  }
  const args = {};
  for (let i = 0; i < list.length; i += 2) {
    if (!allowed.includes(list[i]) || args[list[i]] !== undefined ||
        !list[i+1] || list[i+1].startsWith("--")) {
      throw new Error("Invalid or duplicate recovery argument.");
    }
    args[list[i]] = list[i+1];
  }
  if (allowed.some((flag) => !args[flag])) throw new Error("Missing recovery argument.");
  return args;
}

export async function selectedBackupSnapshot(env = process.env, send = fetch) {
  if (env.RA_STORAGE_BACKEND !== "supabase") {
    throw new Error("Encrypted export requires the selected Supabase backend. JSON storage has no supported archive source.");
  }
  const profile = resolveDatasetProfile(env);
  const snapshot = await readRemoteSnapshot(endpoint(profile.base, profile.secret), profile.ownerId, send);
  assertDatasetPurpose(snapshot.document, profile.mode);
  return snapshot;
}

export async function main(command = process.argv[2], rest = process.argv.slice(3)) {
  const args = argsFor(command, rest);
  if (command === "backup") {
    const snapshot = await selectedBackupSnapshot();
    const passphrase = await hiddenPassphrase("New backup passphrase (not echoed): ");
    const confirmation = await hiddenPassphrase("Confirm backup passphrase (not echoed): ");
    if (passphrase !== confirmation) throw new Error("Backup passphrase confirmation did not match.");
    const encoded = encryptSnapshot(snapshot, passphrase);
    const saved = await writeNewPrivateFile(args["--output"], encoded, passphrase);
    process.stdout.write("Encrypted backup written and verified: " + saved +
      "\nIMPORTANT: Download a copy into user-controlled storage outside this Codespace and Supabase.\n");
    return;
  }
  const content = await readArchive(resolve(args["--input"]));
  const passphrase = await hiddenPassphrase("Backup passphrase (not echoed): ");
  const snapshot = decryptSnapshot(content, passphrase);
  if (command === "verify") {
    process.stdout.write("Encrypted backup verified. Dataset revision " + snapshot.revision +
      "; records: " + snapshot.document.relationships.length + " people, " +
      (snapshot.document.captures ?? []).length + " captures, " +
      (snapshot.document.moments ?? []).length + " moments, " +
      (snapshot.document.connectionJourneys ?? []).length + " connection journeys.\n");
    return;
  }
  if (command === "drill") {
    process.stdout.write("Backup authenticated. Starting isolated PostgreSQL recovery.\n");
    await restoreIntoDisposablePostgres(snapshot);
    process.stdout.write("Independent recovery PASSED. Restored document matches SHA-256, private access and occupied-destination checks passed, disposable database removed. Source revision " +
      snapshot.revision + "; records: " + snapshot.document.relationships.length + " people, " +
      (snapshot.document.captures ?? []).length + " captures, " +
      (snapshot.document.moments ?? []).length + " moments, " +
      (snapshot.document.connectionJourneys ?? []).length + " connection journeys.\n");
    return;
  }
  // A distinct project is required: a new namespace in the *same* project
  // does not count as independent environmental recovery.
  const target = endpoint(process.env.RA_RECOVERY_TARGET_URL, process.env.RA_RECOVERY_TARGET_SECRET_KEY);
  if (target.base === snapshot.sourceProjectUrl) {
    throw new Error("Independent recovery requires a different Supabase project, not a second namespace in the source project.");
  }
  await restoreToEmptyDataset(target, args["--target-owner"], snapshot);
  process.stdout.write("Recovery succeeded and was re-read with matching SHA-256 content. The source dataset was not changed.\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((error) => {
    process.stderr.write("Recovery error: " + (error instanceof Error ? error.message : "unknown failure") + "\n");
    process.exitCode = 1;
  });
}

import { createHash, randomBytes } from "node:crypto";
import { open, lstat, readFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { requirePersonalDatasetProfile } from "./dataset-profile.mjs";
import { evaluationBuild } from "./local-evaluation-revision.mjs";

const lifetime = 10 * 60_000;
const digest = value => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const denied = () => Error("A fresh private evaluation approval is required.");
export function evaluationScope(env = process.env) {
  if (env.NODE_ENV !== "production" || env.CODESPACES !== "true" ||
      env.RA_PERSONAL_LOCAL_EVALUATION !== "selected-v1" || !/^[a-f0-9]{40}$/.test(evaluationBuild) ||
      env.RA_PERSONAL_EVALUATION_REVISION !== evaluationBuild || env.RA_RELEASE_PREVIEW ||
      env.RA_CONNECTED_CONTEXT_FIXTURE || env.NEXT_TELEMETRY_DISABLED !== "1" || env.NODE_DEBUG ||
      env.NODE_DEBUG_NATIVE || env.OTEL_EXPORTER_OTLP_ENDPOINT || env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT ||
      env.NEXT_OTEL_VERBOSE === "1") throw denied();
  const profile = requirePersonalDatasetProfile(env);
  return digest(["local-plan-evaluation-v1", evaluationBuild, profile.base, profile.ownerId]);
}

const directory = () => join(process.cwd(), ".data");
const pathFor = state => join(directory(), "local-evaluation." + state);
async function protectedDirectory() {
  const dir = await lstat(directory());
  if (!dir.isDirectory() || dir.uid !== process.getuid() || (dir.mode & 0o077)) throw denied();
}
async function readGrant(state) {
  await protectedDirectory();
  const file = pathFor(state);
  const stat = await lstat(file);
  if (!stat.isFile() || stat.uid !== process.getuid() || stat.nlink !== 1 ||
      (stat.mode & 0o077) || stat.size > 512) throw denied();
  const grant = JSON.parse(await readFile(file, "utf8"));
  if (grant.scope !== evaluationScope() || !Number.isSafeInteger(grant.until) ||
      grant.until <= Date.now() || grant.until > Date.now() + lifetime) throw denied();
  return grant;
}
// Only the private terminal can issue or revoke. Files contain digests and an expiry.
export async function issueEvaluation() {
  const scope = evaluationScope();
  await protectedDirectory();
  try { await lstat(pathFor("used")); throw denied(); }
  catch (error) { if (error.code !== "ENOENT") throw error; }
  const code = randomBytes(24).toString("base64url");
  const file = await open(pathFor("allow"), "wx", 0o600);
  try { await file.writeFile(JSON.stringify({scope, ticket: digest(code), until: Date.now() + lifetime})); }
  finally { await file.close(); }
  return code;
}
export async function claimEvaluation(code) {
  if (typeof code !== "string" || !/^[A-Za-z0-9_-]{32}$/.test(code)) throw denied();
  const grant = await readGrant("allow");
  if (grant.ticket !== digest(code)) throw denied();
  // Only one worker may create a review for this ticket. Never re-arm on failure.
  await rename(pathFor("allow"), pathFor("used"));
  await checkEvaluation(grant);
  return grant;
}
export async function checkEvaluation(grant) {
  const current = await readGrant("used");
  if (grant.ticket !== current.ticket || grant.scope !== current.scope || grant.until !== current.until) throw denied();
}
export async function revokeEvaluation() {
  await protectedDirectory();
  for (const state of ["allow", "used"]) {
    await unlink(pathFor(state)).catch(error => { if (error.code !== "ENOENT") throw error; });
  }
}

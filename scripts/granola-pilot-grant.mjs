// One-use operator authorization. Neither file contains source metadata, a provider response or a credential.
import {createHash,randomUUID} from "node:crypto";
import {lstat,open,readFile,rename,unlink} from "node:fs/promises";
import {lstatSync,readFileSync} from "node:fs";
import {parseEnv} from "node:util";
import {join} from "node:path";
import {requirePersonalDatasetProfile} from "./dataset-profile.mjs";

const unavailable = () => new Error("A fresh private one-meeting approval is required.");
export function personalPilotSettings(env=process.env) {
  if (env.RA_PERSONAL_GRANOLA_IMPORT || env.RA_PERSONAL_GRANOLA_PILOT!=="read-only") throw unavailable();
  return personalSettings(env,"read-only-pilot");
}

// This snapshot and its request budget are a proposal until explicitly enabled
// in the owner-only file. Never inherit the manual capture model or API key.
export const selectedModel = "gpt-4.1-mini-2025-04-14";
export const selectedBudget = "whole-v2/omit-contact-turns/1-request/32768-input/2048-output";

export function personalImportSettings(env=process.env) {
  const memory=env.RA_PERSONAL_GRANOLA_IMPORT==="selected-memory";
  if ((!memory && env.RA_PERSONAL_GRANOLA_IMPORT!=="selected-review") || env.RA_PERSONAL_GRANOLA_PILOT) throw unavailable();
  const config=personalSettings(env,"selected-import");
  // In the grant-free mode the activation and binding must come from the protected file.
  const dir=lstatSync(".data"), file=lstatSync(".data/personal.env");
  if (!dir.isDirectory() || !file.isFile() || file.nlink!==1 || file.size>65536 ||
      [dir,file].some(s=>s.uid!==process.getuid() || (s.mode & 0o077)!==0)) throw unavailable();
  const settings=parseEnv(readFileSync(".data/personal.env","utf8"));
  for (const k of ["RA_PERSONAL_GRANOLA_IMPORT","RA_PERSONAL_GRANOLA_OWNER","RA_PERSONAL_GRANOLA_KEY","RA_PERSONAL_GRANOLA_CONNECTION_ID","RA_PERSONAL_GRANOLA_OWNER_ALIASES"]) {
    if (settings[k]!==env[k]) throw unavailable();
  }
  if (!memory) return {...config, model:null};
  for (const k of ["RA_PERSONAL_GRANOLA_MODEL","RA_PERSONAL_GRANOLA_MODEL_KEY","RA_PERSONAL_GRANOLA_BUDGET","RA_PERSONAL_GRANOLA_WRITE",
    "RA_PERSONAL_SUPABASE_URL","RA_PERSONAL_DB_OWNER_ID"]) {
    if (!settings[k] || settings[k]!==env[k]) throw unavailable();
  }
  const modelKey=settings.RA_PERSONAL_GRANOLA_MODEL_KEY;
  if (settings.RA_PERSONAL_GRANOLA_MODEL!==selectedModel || settings.RA_PERSONAL_GRANOLA_BUDGET!==selectedBudget ||
      settings.RA_PERSONAL_GRANOLA_WRITE!=="selected-derived-memory" || modelKey.length>4096 || /[^\x21-\x7e]/.test(modelKey)) throw unavailable();
  const epoch=createHash("sha256").update(JSON.stringify([config.epoch,"selected-memory",selectedModel,selectedBudget,modelKey])).digest("hex");
  return {...config,epoch,model:selectedModel,modelKey};
}
function personalSettings(env,mode) {
  if (env.NEXT_TELEMETRY_DISABLED!=="1" || env.NODE_DEBUG || env.NODE_DEBUG_NATIVE || env.OTEL_EXPORTER_OTLP_ENDPOINT ||
      env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || env.NEXT_OTEL_VERBOSE==="1" || env.NODE_ENV!=="production" || env.CODESPACES!=="true" || env.VITEST || env.RA_RELEASE_PREVIEW ||
      env.RA_GRANOLA_PILOT_FIXTURE || env.RA_GRANOLA_IMPORT_FIXTURE) throw unavailable();
  const profile=requirePersonalDatasetProfile(env);
  const owner=env.RA_PERSONAL_GRANOLA_OWNER?.trim().toLowerCase(), binding=env.RA_PERSONAL_GRANOLA_CONNECTION_ID;
  const key=env.RA_PERSONAL_GRANOLA_KEY, zone=env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver";
  if (!owner || owner.length>254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(owner) ||
      !binding || !/^[a-zA-Z0-9_-]{8,80}$/.test(binding) || !key || key.length>4096 || /[^\x21-\x7e]/.test(key)) throw unavailable();
  new Intl.DateTimeFormat("en",{timeZone:zone});
  const hash=values=>createHash("sha256").update(JSON.stringify(values)).digest("hex");
  const scope=hash(["personal",profile.base,profile.ownerId,owner,binding]);
  const aliases=(env.RA_PERSONAL_GRANOLA_OWNER_ALIASES || "").split(",").map(s=>s.trim().toLowerCase()).filter(Boolean);
  if (aliases.length>8 || aliases.some(s=>s.length>254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(s))) throw unavailable();
  return {scope,epoch:hash([mode,scope,key,zone,aliases]),owner,key,zone,aliases};
}
async function protectedDirectory(root) {
  const dir=join(root,".data");
  const stat=await lstat(dir);
  if (!stat.isDirectory() || stat.uid!==process.getuid() || (stat.mode & 0o077)!==0) throw unavailable();
  return dir;
}
export async function issuePilotGrant(epoch,root=process.cwd()) {
  const dir=await protectedDirectory(root);
  const settings=await lstat(join(dir,"personal.env"));
  if (!settings.isFile() || settings.uid!==process.getuid() || (settings.mode & 0o077)!==0) throw unavailable();
  const file=await open(join(dir,"granola-pilot.allow"),"wx",0o600);
  try {await file.writeFile(JSON.stringify({epoch,until:Date.now()+600_000}));} finally {await file.close();}
}
export async function reservePilotGrant(epoch,root=process.cwd()) {
  const dir=await protectedDirectory(root), claimed=join(dir,".granola-claimed-"+randomUUID());
  // Only one process can win the rename. A crash cannot re-arm a used approval.
  await rename(join(dir,"granola-pilot.allow"),claimed);
  try {
    const stat=await lstat(claimed);
    if (!stat.isFile() || stat.uid!==process.getuid() || stat.nlink!==1 || (stat.mode & 0o077)!==0 || stat.size>256) throw unavailable();
    const grant=JSON.parse(await readFile(claimed,"utf8"));
    if (grant.epoch!==epoch || !Number.isSafeInteger(grant.until) || grant.until<=Date.now() || grant.until>Date.now()+600_000) throw unavailable();
  } finally {await unlink(claimed);}
}

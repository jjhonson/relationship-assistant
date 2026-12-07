// One-use operator authorization. Neither file contains source metadata, a provider response or a credential.
import {createHash,randomUUID} from "node:crypto";
import {lstat,open,readFile,rename,unlink} from "node:fs/promises";
import {join} from "node:path";
import {requirePersonalDatasetProfile} from "./dataset-profile.mjs";

const unavailable = () => new Error("A fresh private one-meeting approval is required.");
export function personalPilotSettings(env=process.env) {
  if (env.NEXT_TELEMETRY_DISABLED!=="1" || env.NODE_DEBUG || env.NODE_DEBUG_NATIVE || env.OTEL_EXPORTER_OTLP_ENDPOINT ||
      env.OTEL_EXPORTER_OTLP_TRACES_ENDPOINT || env.NEXT_OTEL_VERBOSE==="1" || env.NODE_ENV!=="production" || env.CODESPACES!=="true" || env.VITEST || env.RA_RELEASE_PREVIEW ||
      env.RA_GRANOLA_PILOT_FIXTURE || env.RA_PERSONAL_GRANOLA_PILOT!=="read-only") throw unavailable();
  const profile=requirePersonalDatasetProfile(env);
  const owner=env.RA_PERSONAL_GRANOLA_OWNER?.trim().toLowerCase(), binding=env.RA_PERSONAL_GRANOLA_CONNECTION_ID;
  const key=env.RA_PERSONAL_GRANOLA_KEY, zone=env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver";
  if (!owner || owner.length>254 || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(owner) ||
      !binding || !/^[a-zA-Z0-9_-]{8,80}$/.test(binding) || !key || key.length>4096 || /[^\x21-\x7e]/.test(key)) throw unavailable();
  new Intl.DateTimeFormat("en",{timeZone:zone});
  const hash=values=>createHash("sha256").update(JSON.stringify(values)).digest("hex");
  const scope=hash(["personal",profile.base,profile.ownerId,owner,binding]);
  return {scope,epoch:hash(["read-only-pilot",scope,key,zone]),owner,key,zone};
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

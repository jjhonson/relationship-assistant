import "server-only";
import { open, unlink } from "node:fs/promises";
import { personalImportSettings, selectedModel } from "../../../scripts/granola-pilot-grant.mjs";
import { digest } from "./meeting";
import { GranolaError } from "./reader";
import type { ImportIdentity } from "./receipts";

type Grant = {epoch:string;binding:string;check:()=>void;personal:boolean};
const grants=new WeakMap<object,Grant>();
const busy=new Set<string>();
const denied=()=>new GranolaError("Selected interpretation permission expired or changed. Open a fresh review.");

// Server-only object identity. No cookie, form field or caller-supplied
// callback alone is sufficient at the store boundary.
export function checkWritePermission(token:object|undefined,input:ImportIdentity,revision:string) {
  const grant=token && grants.get(token);
  if (!grant || grant.binding!==digest([input,revision])) throw denied();
  grant.check();
  if (grant.personal || process.env.RA_DATASET_MODE==="personal") {
    const config=personalImportSettings();
    if (!grant.personal || config.model!==selectedModel || config.scope!==input.scope || config.epoch!==grant.epoch) throw denied();
  }
}

export async function withSelectedPermission<T>(input:ImportIdentity,revision:string,epoch:string,personal:boolean,
    check:()=>void, work:(permission:object)=>Promise<T>):Promise<T> {
  if (busy.has(input.scope)) throw new GranolaError("Another interpretation is in progress. Check the receipt before trying again.");
  const token={};
  grants.set(token,{binding:digest([input,revision]),epoch,personal,check});
  busy.add(input.scope);
  let lease;
  try {
    checkWritePermission(token,input,revision);
    if (personal) {
      try {lease=await open(".data/selected-memory.lock","wx",0o600);}
      catch {throw new GranolaError("A selected interpretation is pending. Check the receipt before retrying.");}
    }
    checkWritePermission(token,input,revision);
    return await work(token);
  } finally {
    grants.delete(token);
    try {if (lease) {await lease.close();await unlink(".data/selected-memory.lock");}}
    finally {busy.delete(input.scope);}
  }
}

import "server-only";
import { open, unlink } from "node:fs/promises";
import { personalImportSettings, selectedBudget, selectedModel } from "../../../scripts/granola-pilot-grant.mjs";
import { digest } from "./meeting";
import { GranolaError } from "./reader";
import type { ImportIdentity } from "./receipts";
import { granolaSession } from "./session";
import type { GranolaReceipt } from "./types";

type SourceBinding = Pick<GranolaReceipt,"range"|"speakerReview"|"encounterDateReview"|"url">;
const sourceBinding = (source:SourceBinding)=>digest([source.range,source.speakerReview,source.encounterDateReview,source.url]);
type Grant = {sent:boolean;payload:string;source:string;epoch:string;binding:string;check:()=>void;personal:boolean};
const grants=new WeakMap<object,Grant>();
const busy=new Set<string>();
const denied=()=>new GranolaError("Selected interpretation permission expired or changed. Open a fresh review.");

// Server-only object identity. No cookie, form field or caller-supplied
// callback alone is sufficient at the store boundary.
export function checkWritePermission(token:object|undefined,input:ImportIdentity,revision:string,source?:SourceBinding) {
  const grant=token && grants.get(token);
  if (!grant || grant.binding!==digest([input,revision])) throw denied();
  if (source && (!grant.sent || grant.source!==sourceBinding(source))) throw denied();
  grant.check();
  if (grant.personal || process.env.RA_DATASET_MODE==="personal") {
    const config=personalImportSettings();
    if (!grant.personal || config.model!==selectedModel || config.scope!==input.scope || config.epoch!==grant.epoch) throw denied();
  }
}

export function checkSelectedPayload(token:object,binding:string) {
  const grant=grants.get(token);
  if (!grant || grant.payload!==binding) throw denied();
  grant.check();
}

export function authorizeSelectedTransfer(token:object,binding:string) {
  checkSelectedPayload(token,binding);
  const grant=grants.get(token)!;
  if (grant.sent) throw denied();
  grant.sent=true;
}

export async function withSelectedPermission<T>(handle:string,input:ImportIdentity,revision:string,
    source:SourceBinding,work:(permission:object)=>Promise<T>):Promise<T> {
  const session=await granolaSession(),review=session.take(handle);
  const personal=!session.fictional;
  if (review.kind!=="review" || !review.offer || !session.send || session.model!==selectedModel ||
      !review.payload || review.payload.day!==input.day || review.payload.binding!==review.offer.binding ||
      review.offer.budget!==selectedBudget || review.offer.model!==session.model || review.offer.day!==input.day || (review.needsSpeaker && !review.offer.speaker) ||
      review.personId!==input.personId || review.expectedVersion!==revision || session.scope!==input.scope ||
      review.identity.email!==input.email || review.identity.confirmedName!==input.confirmedName ||
      review.metadata!==input.metadata || review.pick.id!==input.noteId || review.pick.version!==input.version ||
      source.speakerReview!==(review.needsSpeaker ? "confirmed-pair" : "named-pair") ||
      digest(source.range)!==digest(review.pick.window) || input.digest!==digest([review.digest,review.personId,input.day,source.speakerReview]))
    throw denied();
  const check=()=>{if (session.take(handle)!==review) throw denied();};
  if (busy.has(input.scope)) throw new GranolaError("Another interpretation is in progress. Check the receipt before trying again.");
  const token={};
  grants.set(token,{sent:false,payload:review.offer.binding,source:sourceBinding(source),binding:digest([input,revision]),epoch:session.epoch,personal,check});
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

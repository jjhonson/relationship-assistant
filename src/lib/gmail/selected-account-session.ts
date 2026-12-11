import "server-only";
import {createHmac,randomBytes} from "node:crypto";
import {seal,unseal} from "./crypto";
import {normalizePersonImportScope,type PersonImportScope} from "./person-import";
import {selectAcrossMailboxes} from "./combined-selection";
import type {BoundedMetadataResult} from "./pilot-metadata";

export type AccountReview = {
  profile:string; session:string; batch:string; epoch:string; until:number;
  scope:PersonImportScope; limit:20|40;
};
const denied = () => Error("This mailbox review is unavailable.");
function binding(review:AccountReview) {
  if (![review.profile,review.session,review.batch,review.epoch].every(v=>typeof v==="string" && v.length>0 && v.length<=256) ||
    !Number.isSafeInteger(review.until) || review.until<=Date.now() || review.until>Date.now()+600_000 ||
    ![20,40].includes(review.limit)) throw denied();
  return JSON.stringify(["selected-mailbox-headers-v1",review.profile,review.session,review.batch,review.epoch,
    review.until,review.limit,normalizePersonImportScope(review.scope)]);
}
function accountKey(review:AccountReview, secret:string) {
  if (secret.length<32) throw denied();
  return createHmac("sha256",secret).update(binding(review)).digest("base64url");
}
// The sealed ticket carries a one-use nonce. Only the private vault has credentials.
// A future issuer must provision that nonce with the same exact account and approval.
export function prepareAccountTicket(review:AccountReview,secret:string) {
  const nonce=randomBytes(24).toString("base64url");
  return {nonce,ticket:seal(nonce,accountKey(review,secret))};
}
type Authority = {
  // Must atomically consume this review nonce against the current epoch across workers.
  claim(review:AccountReview,nonce:string):Promise<string|null>;
  current(review:AccountReview,handle:string):Promise<boolean>;
  identity(handle:string):Promise<string>;
  headers(handle:string,scope:PersonImportScope,limit:number):Promise<BoundedMetadataResult>;
};
type Selection = {review:AccountReview;ticket:string};

// No live construction site or body/transfer operation. A successful review
// returns the existing planner's source-qualified selection for later consent.
export async function reviewSelectedAccounts(selection:Selection[],secret:string,vault:Authority,imported:string[]=[]) {
  if (selection.length<1 || selection.length>2) throw denied();
  const accounts=structuredClone(selection);
  const first=accounts[0].review;
  const scopes=accounts.map(({review})=>{
    if (review.limit !== 40/accounts.length || review.profile!==first.profile || review.batch!==first.batch ||
        review.session!==first.session || review.scope.memoryRevision!==first.scope.memoryRevision) throw denied();
    return normalizePersonImportScope(review.scope);
  });
  const accepted:{review:AccountReview;handle:string}[]=[];
  async function check(review:AccountReview,handle:string) {
    binding(review);
    if (!await vault.current(review,handle)) throw denied();
    binding(review);
  }
  const result=await selectAcrossMailboxes(scopes,async(scope,limit)=>{
    const {review,ticket}=accounts[scopes.indexOf(scope)];
    if (ticket.length>512) throw denied();
    const nonce=unseal(ticket,accountKey(review,secret));
    if (!nonce || !/^[A-Za-z0-9_-]{32}$/.test(nonce)) throw denied();
    const handle=await vault.claim(review,nonce);
    if (!handle) throw denied();
    await check(review,handle);
    if (await vault.identity(handle)!==scope.mailboxAddress) throw denied();
    await check(review,handle);
    const headers=await vault.headers(handle,scope,limit);
    await check(review,handle);
    accepted.push({review,handle});
    return headers;
  },imported);
  // One mailbox may have been disconnected while the other was being read.
  await Promise.all(accepted.map(({review,handle})=>check(review,handle)));
  return result;
}

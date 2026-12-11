import "server-only";
import {createHash,randomBytes} from "node:crypto";
import {ownedEventScope,reviewedGoogleCalendarReader} from "./google-calendar-request";
import {reviewCalendar,type CalendarEvent,type PreparationGrant} from "./selected-calendar";
import type {RelationshipRecord} from "./relationship-record";

// A future private vault must attest identity, ownership and scope independently
// of the reviewed grant. Only opaque references cross this interface.
type Lease = {handle:string; account:string; ownedCalendar:string; scopes:string[]; expiresAt:number; refreshUntil:number};
type Vault = {
  exchange(input:{code:string; verifier:string; redirectUri:string},signal:AbortSignal):Promise<Lease>;
  rotate(handle:string,signal:AbortSignal):Promise<Lease>;
  revoke(handle:string,signal:AbortSignal):Promise<void>;
  read(handle:string,url:string,signal:AbortSignal):Promise<Response>;
};
const redirectUri = "http://localhost:3001/api/calendar/callback";
const denied = () => Error("Owned-calendar review unavailable.");
async function bounded<T>(operation:(signal:AbortSignal)=>Promise<T>) {
  const controller = new AbortController();
  const deadline = Promise.withResolvers<never>();
  const timer = setTimeout(()=>{controller.abort();deadline.reject(denied());},8000);
  try { return await Promise.race([operation(controller.signal),deadline.promise]); }
  catch { throw denied(); }
  finally { clearTimeout(timer); controller.abort(); }
}
function fields(object:unknown, allowed:string[]) {
  return object !== null && typeof object === "object" && !Array.isArray(object) &&
    Object.keys(object).every(k=>allowed.includes(k));
}
function validEvent(event:CalendarEvent) {
  if (!fields(event,["id","iCalUID","recurringEventId","originalStartTime","status","visibility","summary",
    "start","end","attendeesOmitted","attendees"]) || typeof event.id !== "string" || !event.id || event.id.length>256) return false;
  const optionalString = (v:unknown) => v === undefined || typeof v === "string";
  const optionalBoolean = (v:unknown) => v === undefined || typeof v === "boolean";
  return [event.iCalUID,event.recurringEventId,event.status,event.visibility,event.summary].every(optionalString) &&
    optionalBoolean(event.attendeesOmitted) &&
    [event.originalStartTime,event.start,event.end].every(t=>t === undefined || (fields(t,["dateTime","timeZone"]) &&
      Object.values(t).every(optionalString))) && (event.attendees === undefined || (Array.isArray(event.attendees) &&
      event.attendees.every(a=>fields(a,["email","self","optional","resource","responseStatus"]) &&
        optionalString(a.email) && optionalString(a.responseStatus) && [a.self,a.optional,a.resource].every(optionalBoolean))));
}
async function readPage(response:Response, signal:AbortSignal) {
  if (response.status !== 200 || response.redirected || !response.body ||
      !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "") ||
      Number(response.headers.get("content-length") ?? 0) > 65536) throw denied();
  const reader = response.body.getReader();
  const cancel = () => {void reader.cancel().catch(()=>{});};
  if (signal.aborted) {cancel();throw denied();}
  signal.addEventListener("abort",cancel,{once:true});
  const chunks:Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const {done,value} = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 65536) {void reader.cancel().catch(()=>{}); throw denied();}
      chunks.push(value);
    }
  } finally { signal.removeEventListener("abort",cancel); reader.releaseLock(); }
  const page = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks)));
  if (!page || !Array.isArray(page.items) || page.items.length > 10 ||
      !page.items.every(validEvent) ||
      Object.keys(page).some(k=>k !== "items" && k !== "nextPageToken") ||
      (page.nextPageToken !== undefined && (typeof page.nextPageToken !== "string" ||
      !page.nextPageToken.length || page.nextPageToken.length > 1024))) throw denied();
  return page as {items:CalendarEvent[];nextPageToken?:string};
}

// No default vault, constructor in a route, token cookie or network transport.
// One private manual review. Shared epoch and vault CAS are deployment prerequisites.
export function calendarSession(granted:PreparationGrant, browserSession:string, current:()=>PreparationGrant|null, vault:Vault) {
  const grant = structuredClone(granted);
  let stopped = false, lease:Lease|null = null;
  let flow:{state:string;verifier:string;until:number}|null = null;
  let busy = false;
  function check() {
    const active = current();
    if (stopped || !browserSession || !grant.id || !grant.account || !grant.calendar || !active ||
        grant.purpose !== "upcoming-preparation-v1" || active.purpose !== grant.purpose || active.id !== grant.id ||
        active.account !== grant.account || active.calendar !== grant.calendar || active.revision !== grant.revision) throw denied();
  }
  function accept(next:Lease) {
    check();
    if (!next || !next.handle || next.account !== grant.account || next.ownedCalendar !== grant.calendar ||
        !Array.isArray(next.scopes) || next.scopes.length !== 1 || next.scopes[0] !== ownedEventScope ||
        !Number.isSafeInteger(next.expiresAt) || next.expiresAt <= Date.now() || !Number.isSafeInteger(next.refreshUntil) ||
        next.refreshUntil <= Date.now()) throw denied();
    lease = structuredClone(next);
  }
  async function adopt(next:Lease) {
    try { accept(next); }
    catch {
      // An exchange or rotation can finish after local disconnect. Ask the vault
      // to release the newly issued handle without restoring local authority.
      if (next?.handle && next.account === grant.account && next.ownedCalendar === grant.calendar) await bounded(signal=>vault.revoke(next.handle,signal)).catch(()=>{});
      throw denied();
    }
  }
  return {
    begin() {
      check();
      if (busy || lease) throw denied();
      const verifier = randomBytes(32).toString("base64url"), state = randomBytes(24).toString("base64url");
      flow = {state,verifier,until:Date.now()+600_000};
      return {state,codeChallenge:createHash("sha256").update(verifier).digest("base64url"),codeChallengeMethod:"S256",
        scope:ownedEventScope,redirectUri};
    },
    async callback(session:string, callback:string, state:string, code:string) {
      check();
      if (busy || !flow || flow.until <= Date.now() || session !== browserSession || callback !== redirectUri ||
          state !== flow.state || !code || code.length > 2048) throw denied();
      const {verifier} = flow;
      flow = null;
      busy = true;
      try { await adopt(await bounded(signal=>vault.exchange({code,verifier,redirectUri},signal))); }
      finally { busy = false; }
    },
    async manualReview(people:RelationshipRecord[]) {
      check();
      if (busy || !lease || lease.refreshUntil <= Date.now()) throw denied();
      busy = true;
      try {
        if (lease.expiresAt <= Date.now()) {
          const previous = lease.handle;
          lease = null; // An uncertain rotation must never replay the old handle.
          await adopt(await bounded(signal=>vault.rotate(previous,signal)));
        }
        const reader = reviewedGoogleCalendarReader(grant,()=>{
          check();
          return lease && lease.refreshUntil > Date.now() ? {...lease,grantId:grant.id} : null;
        },request => bounded(async signal => readPage(await vault.read(lease!.handle,request.url,signal),signal)));
        const review = await reviewCalendar(grant,people,reader);
        check();
        const rows = review.coverage === "complete" ? review.rows.filter(row=>!grant.excluded.includes(row.key))
          .sort((a,b)=>a.start.localeCompare(b.start)).slice(0,3) : [];
        return {...review,rows};
      } finally { busy = false; }
    },
    async disconnect() {
      stopped = true; flow = null;
      const handle = lease?.handle;
      lease = null;
      if (!handle) return "local-only";
      try { await bounded(signal=>vault.revoke(handle,signal)); return "revoked"; }
      catch { return "upstream-unconfirmed"; }
    },
  };
}

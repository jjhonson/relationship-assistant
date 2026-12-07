import "server-only";
import { randomUUID } from "node:crypto";
import type { RelationshipRecord, RelationshipSource } from "../relationship-record";
import { cookies } from "next/headers";
import { granolaConnection } from "./connection";
import { GranolaError, type Window, type Turn } from "./reader";

type Pick = {kind:"note"; id:string; version:string; window:Window|null};
type Listing = {kind:"page"; before:string; cursors:string[]};
type Selection = Pick | Listing | {kind:"passage";pick:Pick} | {kind:"review"; pick:Pick; personId:string; expectedLabel:string; digest:string; supportedDay:string;
  needsSpeaker:boolean; email:string; metadata:string; turns:Turn[]|null};
type Saved = {person:RelationshipRecord;source:RelationshipSource};
type Pending = {token:string;digest:string;result:Promise<Saved>};
type Session = {pending?:Pending;epoch:string; until:number; items:Map<string,Selection>; stop:AbortController; timer:NodeJS.Timeout};
const globalSessions=globalThis as typeof globalThis & {raGranolaSessions?:Map<string,Session>};
const sessions=globalSessions.raGranolaSessions ??= new Map<string,Session>();
const name="ra-granola-review";
function expire(id:string) {
  const session=sessions.get(id);
  if (!session) return;
  clearTimeout(session.timer);
  session.stop.abort();
  session.items.clear();
  sessions.delete(id);
}
export async function endSession() {
  const jar=await cookies();
  const id=jar.get(name)?.value;
  if (id) expire(id);
  jar.set(name,"closed",{httpOnly:true,sameSite:"strict",secure:process.env.RA_DATASET_MODE==="personal",maxAge:600,path:"/"});
}
export async function granolaSession(open:boolean|"evidence"=false) {
  const connection=granolaConnection();
  const jar=await cookies();
  let id=jar.get(name)?.value ?? "";
  for (const [key,s] of sessions) if (s.until<=Date.now()) expire(key);
  if (open==="evidence" && id==="closed") throw new GranolaError("Granola was disconnected. Open the meeting list to reconnect.");
  if (open===true || (open==="evidence" && !id)) {
    expire(id);
    if (sessions.size>=64) expire(sessions.keys().next().value!);
    id=randomUUID();
    const timer=setTimeout(()=>expire(id),600_000);
    timer.unref();
    sessions.set(id,{epoch:connection.epoch,until:Date.now()+600_000,items:new Map(),stop:new AbortController(),timer});
    jar.set(name,id,{httpOnly:true,sameSite:"strict",secure:!connection.fictional,maxAge:600,path:"/"});
  }
  const session=sessions.get(id);
  function check() {
    if (!session || sessions.get(id)!==session || session.until<=Date.now() || granolaConnection().epoch!==session.epoch)
      throw new GranolaError("This review expired or was cancelled. Reopen Granola.");
  }
  check();
  function put(value:Selection) {
    check();
    if (value.kind==="review") {
      for (const [key,old] of session!.items) if (old.kind==="review") session!.items.delete(key);
    }
    if (session!.items.size>=30) throw new GranolaError("Start a fresh meeting review.");
    const token=randomUUID();
    session!.items.set(token,value);
    return token;
  }
  function take(token:string) {
    check();
    const item=session!.items.get(token);
    if (!item) throw new GranolaError("Select a meeting from the current list.");
    return item;
  }
  async function commitOnce(token:string,digest:string,work:()=>Promise<Saved>) {
    check();
    const active=session!.pending;
    if (active) {
      if (active.token===token && active.digest===digest) return active.result;
      throw new GranolaError("Another save is in progress. Check its receipt before retrying.");
    }
    const result=work();
    session!.pending={token,digest,result};
    try {return await result;} finally {delete session!.pending;}
  }
  return {...connection,clear:()=>{check();session!.items.clear();},reader:connection.reader.withSignal(session!.stop.signal),put,take,check,commitOnce};
}

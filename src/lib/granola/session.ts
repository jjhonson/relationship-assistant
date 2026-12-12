import "server-only";
import {randomUUID} from "node:crypto";
import {cookies} from "next/headers";
import type {RelationshipRecord,RelationshipSource} from "../relationship-record";
import {granolaConnection} from "./connection";
import {GranolaError,type Window} from "./reader";
import {checkOrigin} from "./origin";
import {pacePilotGet} from "./pilot-connection";
import type {Correspondent} from "./receipts";

type Pick = {kind:"note"; id:string; version:string; header:string; window:Window|null};
export type Review = {
  pick:Pick; digest:string; metadata:string; legacyMetadata:string; supportedDay:string; days:string[]; needsSpeaker:boolean; until:number;
  payload?:{day:string;binding:string;omitted:number};
  modelLimit?:{reason:"size"|"private";start:string}; identity:Correspondent; title:string; scheduledDay:string; timedDay:string; ownerLabel:string; otherLabel:string; count:number;
};
type Selection = Pick | {kind:"page";before:string;cursors:string[]} | {kind:"passage";pick:Pick} |
  (Review & ({kind:"choice"} | {kind:"review";personId:string;expectedVersion:string;expectedLabel:string;offer?:{day:string;speaker:boolean;model:string;budget:string;binding:string}}));
type Saved = {person:RelationshipRecord;source:RelationshipSource};
type Session = {expectedPerson?:string;scope:string; generation:number; pending?:{token:string;digest:string;result:Promise<Saved>};
  challenge:string; epoch:string; until:number; items:Map<string,Selection>; stop:AbortController; timer:NodeJS.Timeout};
const globalSessions=globalThis as typeof globalThis & {raGranolaSessions?:Map<string,Session>};
const sessions=globalSessions.raGranolaSessions ??= new Map<string,Session>();
const name="ra-granola-review";
const lifetime=30*60_000;
function expire(id:string) {
  const session=sessions.get(id);
  if (!session) return;
  clearTimeout(session.timer);
  session.stop.abort();
  session.items.clear();
  sessions.delete(id);
}
export async function openSession(expectedPerson?:string) {
  const connection=granolaConnection();
  await checkOrigin(connection.fictional);
  const jar=await cookies(), id=randomUUID(), challenge=randomUUID(), until=Date.now()+lifetime;
  expire(jar.get(name)?.value ?? "");
  if (sessions.size>=64) expire(sessions.keys().next().value!);
  const timer=setTimeout(()=>expire(id),lifetime);
  timer.unref();
  sessions.set(id,{expectedPerson,scope:connection.scope,generation:0,epoch:connection.epoch,until,challenge,items:new Map(),stop:new AbortController(),timer});
  jar.set(name,id,{httpOnly:true,sameSite:"strict",secure:true,maxAge:lifetime/1000,path:"/"});
  return {challenge,until};
}
export async function endSession(challenge?:string,leave=false) {
  const connection=granolaConnection();
  await checkOrigin(connection.fictional);
  const jar=await cookies(), id=jar.get(name)?.value ?? "";
  if (challenge!==undefined && sessions.get(id)?.challenge!==challenge) return false;
  const state=sessions.get(id);
  if (leave && state && connection.fictional) {
    // The separate, user-initiated evidence viewer can reuse the verified cookie.
    // Invalidate every picker handle and halt any in-flight reads or saves.
    state.generation++;
    state.items.clear();
    state.stop.abort();
    state.stop=new AbortController();
    state.challenge=randomUUID();
    return true;
  }
  expire(id);
  if (challenge===undefined) jar.set(name,"closed",{httpOnly:true,sameSite:"strict",secure:true,maxAge:600,path:"/"});
  return true;
}
export async function granolaSession(access:"picker"|"evidence"="picker") {
  const id=(await cookies()).get(name)?.value ?? "";
  const session=sessions.get(id);
  function authorizedConnection() {
    try {
      const connection=granolaConnection();
      if (session && connection.epoch!==session.epoch) throw new GranolaError("The private connection changed. List meetings again.");
      return connection;
    } catch(error) {expire(id);throw error;}
  }
  const connection=authorizedConnection();
  await checkOrigin(connection.fictional);
  if (access==="evidence" && (!connection.fictional || id==="closed")) throw new GranolaError("Historical passage access is disabled or disconnected.");
  function check() {
    if (!session || sessions.get(id)!==session || session.until<=Date.now())
      throw new GranolaError("This review expired or was cancelled. List meetings again.");
    authorizedConnection();
  }
  check();
  const state=session!;
  const pace=connection.fictional ? undefined : pacePilotGet;
  function discardReview() {
    for (const [key,item] of state.items) if (item.kind==="review" || item.kind==="choice" || item.kind==="passage") state.items.delete(key);
  }
  function beginSelection() {
    check();discardReview();
    const generation=++state.generation;
    const current=()=>{
      check();
      if (state.generation!==generation) throw new GranolaError("This meeting selection was replaced.");
    };
    return {reader:connection.reader.withSignal(state.stop.signal,current,pace),current};
  }
  function put(value:Selection) {
    check();
    if (value.kind==="review" || value.kind==="choice") discardReview();
    if (state.items.size>=30) throw new GranolaError("Start a fresh meeting review.");
    const token=randomUUID();
    state.items.set(token,value);
    return token;
  }
  function take(token:string) {
    check();
    const item=state.items.get(token);
    if (!item) throw new GranolaError("Select a meeting from the current list.");
    if ("until" in item && item.until<=Date.now()) {
      state.items.delete(token);
      throw new GranolaError("This review expired. Review the selected meeting again.");
    }
    return item;
  }
  async function commitOnce(token:string,digest:string,work:()=>Promise<Saved>) {
    check();
    const active=state.pending;
    if (active) {
      if (active.token===token && active.digest===digest) return active.result;
      throw new GranolaError("Another save is in progress. Check its receipt before retrying.");
    }
    const result=work();
    state.pending={token,digest,result};
    try {return await result;} finally {delete state.pending;}
  }
  return {...connection,expectedPerson:state.expectedPerson,signal:state.stop.signal,challenge:state.challenge,until:state.until,clear:()=>{check();state.items.clear();},
    reader:connection.reader.withSignal(state.stop.signal,check,pace),forget:(handle:string)=>state.items.delete(handle),put,take,check,commitOnce,beginSelection};
}

export function invalidateGranolaSessions(scope:string) {
  for (const [id,session] of sessions) if (session.scope===scope) expire(id);
}

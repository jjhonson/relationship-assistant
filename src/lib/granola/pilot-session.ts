import "server-only";
import {randomUUID} from "node:crypto";
import {cookies,headers} from "next/headers";
import {pilotConnection,pacePilotGet} from "./pilot-connection";
import {digest} from "./meeting";
import {GranolaError,type NoteMeta} from "./reader";

const cookie="ra-granola-pilot";
type Phase="ready"|"listing"|"listed"|"reading";
type Session={
  challenge:string; epoch:string; until:number; phase:Phase; stop:AbortController; timer:NodeJS.Timeout;
  choices:Map<string,{id:string;version:string;header:string}>; next:string; cursor:string; before:string;
};
const globals=globalThis as typeof globalThis & {raGranolaPilot?:Map<string,Session>};
const sessions=globals.raGranolaPilot ??=new Map<string,Session>();
function expire(id:string) {
  const s=sessions.get(id);
  if (!s) return;
  clearTimeout(s.timer);
  s.stop.abort();
  s.choices.clear();
  sessions.delete(id);
}
async function checkOrigin(fixture:boolean) {
  const h=await headers(), host=h.get("host");
  const allowed=fixture ? /^(localhost|127\.0\.0\.1):[0-9]{1,5}$/.test(host ?? "") : host==="localhost:3001";
  if (!allowed || h.get("origin")!=="http://"+host || (h.has("x-forwarded-host") && h.get("x-forwarded-host")!==host) ||
      (h.has("sec-fetch-site") && h.get("sec-fetch-site")!=="same-origin")) throw new GranolaError("Open this pilot in the private loopback browser.");
}
export async function openPilotSession() {
  const config=pilotConnection();
  await checkOrigin(config.fixture);
  const jar=await cookies(), old=jar.get(cookie)?.value;
  if (old) expire(old);
  if (sessions.size>=32) expire(sessions.keys().next().value!);
  const id=randomUUID(),challenge=randomUUID(),until=Date.now()+300_000;
  const timer=setTimeout(()=>expire(id),300_000);
  timer.unref();
  sessions.set(id,{challenge,epoch:config.epoch,until,phase:"ready",stop:new AbortController(),timer,choices:new Map(),next:"",cursor:"",before:""});
  jar.set(cookie,id,{httpOnly:true,sameSite:"strict",secure:true,maxAge:300,path:"/home/granola"});
  return {challenge,until};
}
export function headerBinding(meta:NoteMeta) {
  return digest([meta.id,meta.owner,meta.title,meta.created,meta.version]);
}
export async function pilotSession(challenge:string) {
  const id=(await cookies()).get(cookie)?.value ?? "";
  const state=sessions.get(id);
  const invalid=()=>new GranolaError("The private session is missing, expired or changed. Start a new approved pilot.");
  if (!state || state.challenge!==challenge) throw invalid();
  function currentConfig() {
    try {
      const config=pilotConnection();
      if (sessions.get(id)!==state || state!.until<=Date.now() || config.epoch!==state!.epoch) throw invalid();
      return config;
    } catch {expire(id);throw invalid();}
  }
  const config=currentConfig();
  await checkOrigin(config.fixture);
  const check=()=>{currentConfig();};
  check();
  return {state,config,check,close:()=>expire(id),reader:config.reader.withSignal(state.stop.signal,check,pacePilotGet)};
}
export async function closePilotSession(challenge?:string) {
  const id=(await cookies()).get(cookie)?.value;
  if (id && (challenge===undefined || sessions.get(id)?.challenge===challenge)) expire(id);
}

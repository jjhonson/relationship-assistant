import "server-only";
import {setTimeout as delay} from "node:timers/promises";
import {personalPilotSettings,reservePilotGrant} from "../../../scripts/granola-pilot-grant.mjs";
import {safeContactEmail} from "../contact-assertions";
import {requirePrivateAlphaRuntime} from "../private-alpha-runtime";
import {fixtureOwner,fixtureTransport} from "./fixture";
import {digest} from "./meeting";
import {GranolaReader,GranolaError} from "./reader";
import {privateGranolaGet} from "./transport";

export function pilotConnection(env=process.env) {
  requirePrivateAlphaRuntime(env);
  if (env.NODE_ENV==="development" && env.RA_RELEASE_PREVIEW==="fictional" && env.RA_GRANOLA_PILOT_FIXTURE==="yes" &&
      env.RA_DATASET_MODE==="fictional" && env.RA_STORAGE_BACKEND==="json" && !env.RA_PERSONAL_GRANOLA_PILOT) {
    const scope=digest(["fictional",fixtureOwner,"release-preview"]);
    return {scope,epoch:digest([scope,"read-only"]),zone:"America/Denver",fixture:true,
      reserve:async()=>{},reader:new GranolaReader(fixtureOwner,"fixture",fixtureTransport)};
  }
  const {scope,epoch,owner,key,zone}=personalPilotSettings(env);
  if (!safeContactEmail(owner)) throw new GranolaError("A verified owner email is required.");
  return {scope,epoch,zone,fixture:false,reserve:async()=>{
    try {await reservePilotGrant(epoch);} catch {throw new GranolaError("A fresh private one-meeting approval is required.");}
  },reader:new GranolaReader(owner,key,privateGranolaGet)};
}

// The single private worker spaces requests, including transcript pages, below five per second.
let nextSlot=0;
export async function pacePilotGet(signal:AbortSignal) {
  const now=performance.now(), wait=Math.max(0,nextSlot-now);
  if (wait>1000) throw new GranolaError("Pilot reads are busy. Stop this attempt.");
  nextSlot=now+wait+210;
  if (wait>0) await delay(Math.ceil(wait),undefined,{signal});
  signal.throwIfAborted();
}

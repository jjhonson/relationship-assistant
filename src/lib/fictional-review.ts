import "server-only";
import { randomUUID } from "node:crypto";
import { checkOrigin } from "./granola/origin";
import { cookies } from "next/headers";
import { requireConnectedPreview } from "./connected-plan";

// One current, expiring selection per browser and purpose. Only fictional,
// minimized review metadata can enter either flow.
const registry=globalThis as typeof globalThis & {connectedReviews?:Map<string,{value:unknown;until:number;purpose:string}>};
const entries=registry.connectedReviews??=new Map();
type Purpose="saved-plan"|"calendar"|"calendar-setup"|"introduction"|"gmail";
export async function requireFictionalOrigin() {
  requireConnectedPreview();
  try {await checkOrigin(true);} catch {throw Error("Open the fictional review in the private loopback browser.");}
}
export function invalidateFictionalReviews(purpose:Purpose,subjectId?:string) {
  requireConnectedPreview();
  for (const [id,entry] of entries) if (entry.purpose===purpose && (!subjectId || (entry.value as {id?:string})?.id===subjectId)) entries.delete(id);
}
export async function closeFictionalReview(purpose:Purpose) {
  await requireFictionalOrigin();
  const jar=await cookies(), name="ra-fixture-"+purpose;
  entries.delete(jar.get(name)?.value??"");
  jar.delete(name);
}
export async function newFictionalReview<T>(purpose:Purpose,value:T) {
  await closeFictionalReview(purpose);
  for (const [id,r] of entries) if (r.until<=Date.now()) entries.delete(id);
  if (entries.size>=64) throw Error("Close another review first.");
  const id=randomUUID();
  entries.set(id,{purpose,value,until:Date.now()+600000});
  (await cookies()).set("ra-fixture-"+purpose,id,{httpOnly:true,sameSite:"strict",path:"/",maxAge:600});
  return id;
}
export async function getFictionalReview<T>(purpose:Purpose,id:string) {
  await requireFictionalOrigin();
  const cookie=(await cookies()).get("ra-fixture-"+purpose)?.value;
  const check=()=>{
    requireConnectedPreview();
    const entry=entries.get(id);
    if (!entry || cookie!==id || entry.purpose!==purpose || entry.until<=Date.now()) throw Error("Review changed or expired. Refresh and select again.");
    return entry.value as T;
  };
  return {value:check(),check,take(){const value=check();entries.delete(id);return value;}};
}

import "server-only";
import {randomUUID} from "node:crypto";
import {cookies} from "next/headers";
import {requirePrivateAlphaRuntime} from "../private-alpha-runtime";
import {resolveDatasetProfile} from "../../../scripts/dataset-profile.mjs";
import {pilotRequested} from "./mode";
import {GranolaError} from "./reader";

const name="ra-granola-removal";
type Review={personId:string;sourceId:string;scope:string;version:string;dataset:string;until:number;handle:string};
const state=globalThis as typeof globalThis & {raRemovalReviews?:Map<string,Review>};
const reviews=state.raRemovalReviews ??=new Map<string,Review>();
export function localGranolaDataset() {
  requirePrivateAlphaRuntime();
  if (pilotRequested()) throw new GranolaError("Local removal is unavailable in the read-only pilot.");
  if (process.env.RA_STORAGE_BACKEND==="supabase") {
    const {mode,base,ownerId}=resolveDatasetProfile();
    return [mode,base,ownerId].join("|");
  }
  if (process.env.RA_DATASET_MODE==="fictional" && process.env.RA_STORAGE_BACKEND==="json") return "fictional:"+process.cwd();
  throw new GranolaError("Open the private relationship dataset to review local memory.");
}
export async function beginRemoval(details:Pick<Review,"personId"|"sourceId"|"scope"|"version">,dataset:string) {
  if (localGranolaDataset()!==dataset) throw new GranolaError("The local dataset changed.");
  const jar=await cookies();
  reviews.delete(jar.get(name)?.value ?? "");
  for (const [key,r] of reviews) if (r.until<=Date.now()) reviews.delete(key);
  if (reviews.size>=64) reviews.delete(reviews.keys().next().value!);
  const id=randomUUID(),handle=randomUUID();
  reviews.set(id,{...details,dataset,until:Date.now()+300_000,handle});
  jar.set(name,id,{httpOnly:true,secure:true,sameSite:"strict",path:"/",maxAge:300});
  return handle;
}
export async function selectedRemoval(handle:string) {
  const jar=await cookies(),id=jar.get(name)?.value ?? "";
  const review=reviews.get(id);
  function check() {
    if (!review || review.handle!==handle || reviews.get(id)!==review || review.until<=Date.now() || localGranolaDataset()!==review.dataset)
      throw new GranolaError("This removal review expired or was replaced. Reopen the saved source.");
  }
  check();
  return {review:review!,check,close:()=>{if (reviews.get(id)===review) reviews.delete(id);}};
}

"use server";

import {revalidatePath} from "next/cache";
import {requireFictionalOrigin,newFictionalReview,getFictionalReview,closeFictionalReview} from "@/lib/fictional-review";
import {declineIntroduction,listRelationships} from "@/lib/relationship-store";
import {possibleIntroduction,type SourceChoice} from "@/lib/private-introduction";
import {relationshipToday} from "@/lib/relationship-cadence";

type Pair={a:SourceChoice;b:SourceChoice;basis:string};
export async function reviewIntroduction(a:SourceChoice,b:SourceChoice,approved:boolean) {
  await requireFictionalOrigin();
  if(approved!==true || !a?.sourceId || !b?.sourceId) throw Error("Choose two sources for this private review.");
  await closeFictionalReview("introduction");
  const result=possibleIntroduction(await listRelationships(),a,b,relationshipToday());
  if(!result) return null;
  const handle=await newFictionalReview<Pair>("introduction",{a,b,basis:result.basis});
  return {sides:result.sides,handle};
}
export async function resumeIntroduction(handle:string) {
  const {value,check}=await getFictionalReview<Pair>("introduction",handle);
  const result=possibleIntroduction(await listRelationships(),value.a,value.b,relationshipToday());
  check();
  return result?.basis===value.basis ? {sides:result.sides,handle} : null;
}
export async function dismissIntroduction(handle:string) {
  const {value,check}=await getFictionalReview<Pair>("introduction",handle);
  await declineIntroduction(value.a,value.b,value.basis,check);
  await closeFictionalReview("introduction");
  revalidatePath("/moments");
}
export async function closeIntroduction() {await closeFictionalReview("introduction");}

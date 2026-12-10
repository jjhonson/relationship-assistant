"use server";

import { getFictionalReview, requireFictionalOrigin } from "@/lib/fictional-review";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { activateSavedPlan, reconsiderHomePlan, recordPlanDecision, retireHomePlan, saveHomePlan } from "@/lib/relationship-store";
import type { PlanDecision } from "@/lib/connected-plan";

export async function authorizePlan(requestId:string, form:FormData) {
  await requireFictionalOrigin();
  if (form.get("approve")!=="yes") throw Error("Choose whether to use the plan on Home.");
  await saveHomePlan(requestId,String(form.get("description")??""),String(form.get("day")??""));
  revalidatePath("/moments");
  revalidatePath("/");
  redirect("/");
}

export async function authorizeSavedPlan(handle:string,day:string,approved:boolean) {
  if(approved!==true) throw Error("Choose whether Home may use this plan.");
  const offer=await getFictionalReview<{id:string;binding:string}>("saved-plan",handle);
  const {id,binding}=offer.value;
  await activateSavedPlan(id,binding,day,offer.take);
  revalidatePath("/moments");
  revalidatePath("/");
}

export async function keepSavedPlanPrivate(handle:string) {
  (await getFictionalReview("saved-plan",handle)).take();
}

export async function cancelPlan(id:string,day:string) {
  await requireFictionalOrigin();
  await retireHomePlan(id,day);
  revalidatePath("/");
  revalidatePath("/moments");
}

export async function respondToPlan(token:string, form:FormData) {
  await requireFictionalOrigin();
  await recordPlanDecision(token,String(form.get("decision")??"") as PlanDecision);
  revalidatePath("/");
}

export async function reconsiderPlan(id:string,basis:string,decision:PlanDecision) {
  await requireFictionalOrigin();
  await reconsiderHomePlan(id,basis,decision);
  revalidatePath("/moments");
  revalidatePath("/");
}

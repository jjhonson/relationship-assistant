"use server";

import { requireFictionalOrigin } from "@/lib/fictional-review";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { reconsiderHomePlan, recordPlanDecision, retireHomePlan, saveHomePlan } from "@/lib/relationship-store";
import type { PlanDecision } from "@/lib/connected-plan";

export async function authorizePlan(requestId:string, form:FormData) {
  await requireFictionalOrigin();
  if (form.get("approve")!=="yes") throw Error("Choose whether to use the plan on Home.");
  await saveHomePlan(requestId,String(form.get("description")??""),String(form.get("day")??""));
  revalidatePath("/moments");
  revalidatePath("/");
  redirect("/");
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

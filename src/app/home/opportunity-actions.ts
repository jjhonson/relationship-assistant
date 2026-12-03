"use server";

import { requirePrivateAlphaRuntime } from "@/lib/private-alpha-runtime";
import { respondToSavedHomeOpportunity } from "@/lib/relationship-store";
import type { HomeFeedbackDecision } from "@/lib/home-opportunity-feedback";
import { revalidatePath } from "next/cache";

/** One explicitly chosen response to a currently displayed, evidence-bound item. */
export async function respondToHomeOpportunity(personId: string, token: string, decision: HomeFeedbackDecision) {
  try {
    requirePrivateAlphaRuntime();
    if (typeof personId !== "string" || !personId || personId.length > 256 ||
        typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token) ||
        !["done", "dismiss", "not-important", "incorrect"].includes(decision)) {
      return {ok:false as const, message:"Choose a valid response."};
    }
    await respondToSavedHomeOpportunity(personId, token, decision, process.env.RELATIONSHIP_USER_LABEL ?? "Jason");
    revalidatePath("/");
    revalidatePath("/relationships");
    revalidatePath("/relationships/" + personId);
    return {ok:true as const};
  } catch {
    // Do not expose raw storage/provider errors or private content.
    return {ok:false as const, message:"The response could not be confirmed. Refresh Home before trying again."};
  }
}

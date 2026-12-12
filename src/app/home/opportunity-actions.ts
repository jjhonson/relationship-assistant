"use server";

import { requirePrivateAlphaRuntime } from "@/lib/private-alpha-runtime";
import { respondToSavedHomeOpportunity, followUpSavedHomeDismissal } from "@/lib/relationship-store";
import type { HomeFeedbackDecision, HomeDismissalReceipt, HomeDismissalFollowup } from "@/lib/home-opportunity-feedback";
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
    const {receipt} = await respondToSavedHomeOpportunity(personId, token, decision, process.env.RELATIONSHIP_USER_LABEL ?? "Jason");
    revalidatePath("/");
    revalidatePath("/relationships");
    revalidatePath("/relationships/" + personId);
    return {ok:true as const, receipt};
  } catch {
    // Do not expose raw storage/provider errors or private content.
    return {ok:false as const, message:"The response could not be confirmed. Refresh Home before trying again."};
  }
}

/** The client receipt is untrusted. Atomic domain validation rechecks the saved
 * version, specific neutral suppression and original attention token. */
export async function followUpHomeDismissal(personId:string,receipt:HomeDismissalReceipt,followup:HomeDismissalFollowup) {
  try {
    requirePrivateAlphaRuntime();
    if (typeof personId !== "string" || !personId || personId.length>256 ||
        !receipt || typeof receipt.token !== "string" || typeof receipt.version !== "string" ||
        !/^[a-f0-9]{64}$/.test(receipt.token) || !/^[a-f0-9]{64}$/.test(receipt.version) ||
        !["commitment","cadence","role-update","birthday"].includes(receipt.kind) ||
        !["undo","not-important","incorrect"].includes(followup)) {
      return {ok:false as const,message:"Choose a valid response."};
    }
    await followUpSavedHomeDismissal(personId,receipt,followup,process.env.RELATIONSHIP_USER_LABEL ?? "Jason");
    revalidatePath("/");
    revalidatePath("/relationships");
    revalidatePath("/relationships/" + personId);
    return {ok:true as const};
  } catch {
    return {ok:false as const,message:"This dismissal may have changed. Refresh Home before trying again."};
  }
}

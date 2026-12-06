"use server";

import { requirePrivateAlphaRuntime } from "@/lib/private-alpha-runtime";

import { revalidatePath } from "next/cache";
import {
  updateConversationReference, correctSavedActionableMemory, dismissSavedConnectionSuggestion,
} from "@/lib/relationship-store";
import type { ActionableMemoryTarget, ActionableMemoryDisposition } from "@/lib/relationship-record";
import { userOwnsCommitment } from "@/lib/connection-subjects";


function revalidateRelationship(personId: string) {
  revalidatePath("/relationships/" + personId);
  revalidatePath("/relationships");
  revalidatePath("/");
}

/** Original memory remains in an audit record, but is retired from active attention. */
export async function correctRelationshipActionableMemory(
  personId: string,
  target: ActionableMemoryTarget,
  formData: FormData,
) {
  requirePrivateAlphaRuntime();
  const raw = formData.get("decision");
  if (raw !== "Done" && raw !== "Not relevant" && raw !== "Incorrect" && raw !== "Edit") {
    throw new Error("Choose how to correct the memory.");
  }
  const decision: ActionableMemoryDisposition = raw;
  if (decision === "Done" && (target.kind !== "open-loop" ||
      !userOwnsCommitment(target.owner, process.env.RELATIONSHIP_USER_LABEL ?? "Jason"))) {
    throw new Error("Only a commitment you made can be marked done here.");
  }
  const originalText = formData.get("replacementText");
  const originalContext = formData.get("replacementContext");
  if (decision === "Edit" && (typeof originalText !== "string" ||
      typeof originalContext !== "string")) {
    throw new Error("Provide a corrected description and context.");
  }
  await correctSavedActionableMemory(personId, target, decision, {
    text: decision === "Edit" ? String(originalText) : "",
    context: decision === "Edit" ? String(originalContext) : "",
  });
  revalidateRelationship(personId);
}

export async function dismissRelationshipConnectionIdea(personId: string, basisId: string) {
  requirePrivateAlphaRuntime();
  await dismissSavedConnectionSuggestion(
    personId, basisId, process.env.RELATIONSHIP_USER_LABEL ?? "Jason",
  );
  revalidateRelationship(personId);
  return { dismissed: true as const };
}


export async function editConversationReference(id:string, source:string, expected:string, form:FormData) {
  requirePrivateAlphaRuntime();
  const url = form.get("reference");
  if (typeof url !== "string") return false;
  const saved = await updateConversationReference(id,source,expected,url.trim());
  if (saved) revalidatePath("/relationships/"+id);
  return saved;
}

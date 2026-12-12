"use server";

import { requirePrivateAlphaRuntime } from "@/lib/private-alpha-runtime";

import { authoredNoteEligible } from "@/lib/authored-note";
import type { StatementDraft } from "@/lib/personal-statement";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { reviewPeopleForMoment } from "@/lib/moment-people";
import {
  reviseMomentWording,
  retractRoleUpdate,
  correctOwnerObservation,
  getPersonalMoment,
  listRelationships,
  savePersonalMoment,
  setPersonalMomentConsideration,
} from "@/lib/relationship-store";


export async function saveUserMoment(formData: FormData) {
  requirePrivateAlphaRuntime();
  const description = String(formData.get("description") ?? "");
  const reflection = String(formData.get("reflection") ?? "");
  const url = String(formData.get("url") ?? "");
  const consideration = formData.get("consider") === "on" ? "consider-people" : "private";
  const requestId = formData.get("submissionId");
  if (typeof requestId !== "string" || !requestId) throw new Error("A private save request identifier is required.");
  const moment = await savePersonalMoment({ description, reflection, url, consideration, requestId });
  revalidatePath("/moments");
  redirect("/moments?saved=" + encodeURIComponent(moment.id));
}

/** Private, explicitly requested, read-only matching. Never sends messages. */
export async function reviewUserMoment(momentId: string) {
  requirePrivateAlphaRuntime();
  const moment = await getPersonalMoment(momentId);
  if (!moment || moment.selectedEvent || moment.submissionDigest?.startsWith("home-plan:")) throw new Error("This source is unavailable for on-demand matching.");
  const people = moment.consideration === "consider-people" ? await listRelationships() : [];
  const timeZone = process.env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver";
  const reviewedAt = new Intl.DateTimeFormat("sv-SE", {
    timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return reviewPeopleForMoment(moment, people, {
    apiKey: process.env.OPENAI_API_KEY ?? "",
    model: process.env.OPENAI_RELATIONSHIP_MODEL,
    reviewedAt,
  });
}


export async function changeMomentConsideration(id: string, formData: FormData) {
  requirePrivateAlphaRuntime();
  const choice = formData.get("consideration");
  if (choice !== "private" && choice !== "consider-people") {
    throw new Error("Invalid moment consideration choice.");
  }
  await setPersonalMomentConsideration(id, choice);
  revalidatePath("/moments");
  redirect("/moments?updated=" + encodeURIComponent(id));
}


export async function reviseOwnerContext(personId:string, sourceId:string, original:import("@/lib/meeting-observations").OwnerObservation, form:FormData) {
  requirePrivateAlphaRuntime();
  const remove = form.get("decision") === "remove";
  const replacement = String(form.get("statement") ?? "").trim();
  if (!remove && !replacement) throw new Error("Enter the corrected first-person statement.");
  await correctOwnerObservation(personId,sourceId,original,remove ? "" : replacement);
  revalidatePath("/moments");
  revalidatePath("/");
  revalidatePath("/relationships/"+personId);
}

export async function retractUserRoleUpdate(id: string) {
  requirePrivateAlphaRuntime();
  await retractRoleUpdate(id);
  revalidatePath("/");
  revalidatePath("/moments");
}

export async function saveStatement(draft: StatementDraft, wording: string, requestId: string) {
  requirePrivateAlphaRuntime();
  if (!authoredNoteEligible(wording)) throw Error("Enter your own statement.");
  let id: string;
  if (draft.mode === "revise") {
    id = await reviseMomentWording(draft.id, draft.version, wording);
  } else {
    if (draft.mode !== "declare" || !["objective","preference"].includes(draft.kind) || !requestId)
      throw Error("Choose a declaration for your own words.");
    const saved = await savePersonalMoment({description: wording, declaration: draft.kind, requestId});
    id = saved.id;
  }
  revalidatePath("/", "layout");
  return "/moments#moment-" + encodeURIComponent(id);
}

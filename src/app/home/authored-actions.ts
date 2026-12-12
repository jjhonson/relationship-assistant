"use server";

import {revalidatePath} from "next/cache";
import {redirect} from "next/navigation";
import {requirePrivateAlphaRuntime} from "@/lib/private-alpha-runtime";
import {rememberAuthoredNote, assignAuthoredNote} from "@/lib/relationship-store";

export async function rememberWords(note:string, requestId:string, scope:{id:string;label:string}|null) {
  requirePrivateAlphaRuntime();
  const capture = await rememberAuthoredNote(note, requestId, scope);
  revalidatePath("/", "layout");
  return "/captures/"+encodeURIComponent(capture.id);
}

export async function assignNote(id:string, form:FormData) {
  requirePrivateAlphaRuntime();
  const target = String(form.get("target") ?? "");
  const name = String(form.get("name") ?? "").trim();
  let personId: string;
  try {
    personId = await assignAuthoredNote(id, target, name);
  } catch {
    redirect("/captures/"+encodeURIComponent(id)+"?review=changed");
  }
  revalidatePath("/", "layout");
  redirect("/relationships/"+encodeURIComponent(personId));
}

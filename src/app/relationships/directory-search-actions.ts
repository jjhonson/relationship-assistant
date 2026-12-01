"use server";

import {requirePrivateAlphaRuntime} from "@/lib/private-alpha-runtime";
import {listRelationships} from "@/lib/relationship-store";
import {resolveDirectoryQuestion} from "@/lib/directory-network-query";
import type {DirectoryQuestionResult} from "@/lib/network-directory";

/** Explicitly read-only. Do not reuse Home's capture action here. */
export async function searchDirectoryQuestion(text:string):Promise<DirectoryQuestionResult>{
  requirePrivateAlphaRuntime();
  if(typeof text!=="string"||!text.trim()||text.length>180||/[\r\n]/.test(text))
    return {state:"unsupported",message:"Ask one short question about a saved employer or job title."};
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:process.env.RELATIONSHIP_USER_TIME_ZONE??"America/Denver",
    year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  return resolveDirectoryQuestion(text,await listRelationships(),today);
}

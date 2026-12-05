"use server";

import {requirePrivateAlphaRuntime} from "@/lib/private-alpha-runtime";
import {listRelationships,listRecentCaptures} from "@/lib/relationship-store";
import {localCaptureEvidence} from "@/lib/capture-calendar";
import {localCityLookup} from "@/lib/geonames-local";
import {resolveDirectoryQuestion} from "@/lib/directory-network-query";
import type {DirectoryQuestionResult} from "@/lib/network-directory";

/** Explicitly read-only. Do not reuse Home's capture action here. */
export async function searchDirectoryQuestion(text:string,selectedCityId?:number):Promise<DirectoryQuestionResult>{
  requirePrivateAlphaRuntime();
  if(typeof text!=="string"||!text.trim()||text.length>180||/[\r\n]/.test(text))
    return {state:"unsupported",message:"Ask one short question about a saved employer, job title or geographic radius."};
  const today=new Intl.DateTimeFormat("sv-SE",{timeZone:process.env.RELATIONSHIP_USER_TIME_ZONE??"America/Denver",
    year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const [records,captures]=await Promise.all([listRelationships(),listRecentCaptures()]);
  return resolveDirectoryQuestion(text,records.map(record=>localCaptureEvidence(record,captures)),today,localCityLookup,selectedCityId);
}

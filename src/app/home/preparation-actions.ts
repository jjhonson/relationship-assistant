"use server";

import {createHash} from "node:crypto";
import {requirePrivateAlphaRuntime} from "@/lib/private-alpha-runtime";
import {getRelationship,listCapturesForRelationship,privatePreparationContext} from "@/lib/relationship-store";
import {localCaptureEvidence} from "@/lib/capture-calendar";
import {prepareConversation} from "@/lib/dialogue-recall";
import {relationshipToday} from "@/lib/relationship-cadence";
import {evidenceBasis} from "@/lib/preparation-evidence";

// Opening a disclosure rechecks the saved evidence. No provider reads, writes
// or excerpt text in the request.
export async function currentPreparationEvidence(personId:string,digest:string,meetingId?:string) {
  requirePrivateAlphaRuntime();
  if(typeof personId!=="string" || personId.length>128 || !/^[a-f0-9]{64}$/.test(digest) ||
    (meetingId!==undefined && (typeof meetingId!=="string" || meetingId.length>128))) return false;
  const person=await getRelationship(personId);
  if(!person) return false;
  const captures=await listCapturesForRelationship(personId);
  const context=await privatePreparationContext(personId,meetingId);
  const brief=prepareConversation(localCaptureEvidence(person,captures),captures,relationshipToday(),context);
  return brief.paragraphs.some(p=>createHash("sha256").update(evidenceBasis(p.evidence)).digest("hex")===digest);
}

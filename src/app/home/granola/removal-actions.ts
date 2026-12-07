"use server";
import {revalidatePath} from "next/cache";
import {reviewGranolaRemoval, removeGranolaSource} from "@/lib/relationship-store";
import {beginRemoval,localGranolaDataset,selectedRemoval} from "@/lib/granola/removal-session";
import {invalidateGranolaSessions} from "@/lib/granola/session";
import {GranolaError} from "@/lib/granola/reader";

export async function reviewRemoval(personId:string,sourceId:string) {
  try {
    const dataset=localGranolaDataset();
    const {version,scope,review}=await reviewGranolaRemoval(personId,sourceId);
    const handle=await beginRemoval({personId,sourceId,scope,version},dataset);
    return {ok:true as const,handle,review};
  } catch (error) {
    return {ok:false as const,message:error instanceof GranolaError ? error.message : "Local removal could not be reviewed."};
  }
}
export async function confirmRemoval(handle:string) {
  try {
    const {review,check,close}=await selectedRemoval(handle);
    await removeGranolaSource(review.personId,review.sourceId,review.version,check);
    invalidateGranolaSessions(review.scope);
    close();
    revalidatePath("/","layout");
    return {ok:true as const,personId:review.personId};
  } catch (error) {
    return {ok:false as const,message:error instanceof GranolaError ? error.message : "Removal could not be confirmed. Reopen the person's history to check."};
  }
}
export async function cancelRemoval(handle:string) {
  try {(await selectedRemoval(handle)).close();} catch { /* An expired review cannot authorize removal. */ }
}

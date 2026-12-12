"use server";

import { revalidatePath } from "next/cache";
import { calendarAccount, fictionalCalendar } from "../../../fixtures/selected-calendar";
import { requireFictionalOrigin } from "@/lib/fictional-review";
import { reviewCalendar, type CalendarReview } from "@/lib/selected-calendar";
import { getFictionalReview, newFictionalReview, invalidateFictionalReviews, closeFictionalReview } from "@/lib/fictional-review";
import { currentCalendarGrant, startCalendarGrant, replaceCalendarCoverage, endCalendarGrant, listRelationships, reconcileCalendarReview, retainCalendarSelection, removeCalendarSelections } from "@/lib/relationship-store";

const studio={account:calendarAccount,calendar:"studio"};
function changedCalendar() {
  revalidatePath("/settings");
  revalidatePath("/");
  revalidatePath("/moments");
  revalidatePath("/relationships/[id]","page");
}
export async function reviewCalendarPermission() {
  await requireFictionalOrigin();
  if(await currentCalendarGrant()) throw Error("A calendar is already connected.");
  return newFictionalReview("calendar-setup",studio);
}
export async function connectCalendarForPreparation(handle:string,approved:boolean) {
  await requireFictionalOrigin();
  if(approved!==true) throw Error("Review the preparation permission first.");
  const {value,check}=await getFictionalReview<typeof studio>("calendar-setup",handle);
  const grant=await startCalendarGrant(value,check);
  await closeFictionalReview("calendar-setup");
  invalidateFictionalReviews("calendar");
  changedCalendar();
  return grant.id;
}
export async function refreshConnectedCalendar(id:string,revision:number,schedule="original") {
  await requireFictionalOrigin();
  const grant=await currentCalendarGrant();
  if(!grant || grant.id!==id || grant.revision!==revision) throw Error("The calendar permission changed.");
  const people=await listRelationships();
  const read=fictionalCalendar(grant,schedule,grant.createdAt);
  const review=await reviewCalendar({account:grant.account,calendar:grant.calendar},people,read);
  await replaceCalendarCoverage(id,revision,review);
  changedCalendar();
}
export async function disconnectConnectedCalendar(id:string,revision:number) {
  await requireFictionalOrigin();
  await endCalendarGrant(id,revision);
  invalidateFictionalReviews("calendar-setup");
  invalidateFictionalReviews("calendar");
  changedCalendar();
}
export async function cancelCalendarPermission() {
  await closeFictionalReview("calendar-setup");
}
export async function refreshSelectedCalendar(account:string,calendar:string,schedule:string) {
  await requireFictionalOrigin();
  if(await currentCalendarGrant()) throw Error("Use the connected calendar settings.");
  const people=await listRelationships();
  const seed=people.find(p=>p.sources.some(s=>s.id==="pasted:tram-workshop"));
  if (!seed) throw Error("The fictional schedule is unavailable.");
  const binding={account,calendar};
  const read=fictionalCalendar(binding,schedule,seed.createdAt);
  invalidateFictionalReviews("calendar");
  const review=await reviewCalendar(binding,people,read);
  const handle=await newFictionalReview("calendar",review);
  const {check}=await getFictionalReview("calendar",handle);
  await reconcileCalendarReview(review,check);
  revalidatePath("/");
  revalidatePath("/moments");
  return {handle,coverage:review.coverage,examined:review.examined,rows:review.rows.map(row=>({
    key:row.key,title:row.title,when:row.start,zone:row.zone,person:people.find(p=>p.id===row.personId)!.personLabel}))};
}
export async function saveSelectedCalendar(handle:string,key:string) {
  const {value,check}=await getFictionalReview<CalendarReview>("calendar",handle);
  const row=value.rows.find(r=>r.key===key);
  if (!row || value.coverage!=="complete") throw Error("Refresh the calendar before selecting this meeting.");
  await retainCalendarSelection(row,check);
  await closeFictionalReview("calendar");
  revalidatePath("/");
  revalidatePath("/moments");
}
export async function withdrawSelectedCalendar(id:string) {
  await requireFictionalOrigin();
  if (typeof id!=="string" || !id) throw Error("Choose a calendar receipt.");
  invalidateFictionalReviews("calendar");
  await removeCalendarSelections(id);
  revalidatePath("/");
  revalidatePath("/moments");
}
export async function disconnectSelectedCalendar() {
  await requireFictionalOrigin();
  invalidateFictionalReviews("calendar");
  await closeFictionalReview("calendar");
  await removeCalendarSelections();
  revalidatePath("/");
  revalidatePath("/moments");
}
export async function closeCalendarReview() {
  await closeFictionalReview("calendar");
}

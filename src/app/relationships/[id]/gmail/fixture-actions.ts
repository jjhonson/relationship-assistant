"use server";

import { revalidatePath } from "next/cache";
import { requireFictionalOrigin } from "@/lib/fictional-review";
import { newFictionalReview,getFictionalReview,closeFictionalReview } from "@/lib/fictional-review";
import { selectAcrossMailboxes,type AccountMessage } from "@/lib/gmail/combined-selection";
import { retrievePersonImportContent } from "@/lib/gmail/person-import-content";
import { matchesAttendee } from "@/lib/granola/meeting";
import { listRelationships,inspectPersonGmailMemory,savePersonGmailMemory } from "@/lib/relationship-store";
import { fictionalGmail,fictionalMailboxes,fictionalMailObservation } from "../../../../../fixtures/connected-gmail";

type Review={id:string;label:string;unavailable:string;rows:AccountMessage[];used:boolean};
const address="rowan@example.test";
async function selectedPerson(id:string) {
  await requireFictionalOrigin();
  const people=await listRelationships();
  const exact=people.filter(p=>matchesAttendee(p,address,new Date().toISOString().slice(0,10)));
  if (exact.length!==1 || exact[0].id!==id || exact[0].disposition!=="Relationship worth managing") throw Error("Choose the confirmed fictional correspondent.");
  return exact[0];
}
export async function reviewFictionalMail(id:string,accounts:string[],unavailable:string,confirmed:boolean) {
  await requireFictionalOrigin();
  if (confirmed!==true || !Array.isArray(accounts) || accounts.some(a=>!fictionalMailboxes.includes(a)) ||
      !["",...fictionalMailboxes].includes(unavailable)) throw Error("Confirm the accounts and correspondent.");
  const person=await selectedPerson(id);
  const scopes=accounts.map(mailboxAddress=>({personId:id,mailboxAddress,confirmedAddresses:[address],memoryRevision:person.gmailMemoryRevision}));
  const result=await selectAcrossMailboxes(scopes,fictionalGmail(unavailable).headers,person.sources.flatMap(s=>s.gmailImport?.providerKey??[]));
  const handle=await newFictionalReview<Review>("gmail",{id,label:person.personLabel,unavailable,rows:result.candidates,used:false});
  return {handle,accounts:result.accounts,held:result.held,rows:result.candidates.map(({scope,candidate})=>({
    account:scope.mailboxAddress,key:candidate.providerKey,id:candidate.messageId,day:candidate.observedAt.slice(0,10),
    subject:candidate.reviewSubject,direction:candidate.direction}))};
}
export async function importFictionalMail(id:string,handle:string,keys:string[],read:boolean,interpret:boolean) {
  const {value,check}=await getFictionalReview<Review>("gmail",handle);
  if (value.used || value.id!==id || read!==true || interpret!==true || !Array.isArray(keys) || !keys.length ||
      keys.length>5 || new Set(keys).size!==keys.length || keys.some(k=>!value.rows.some(r=>r.candidate.providerKey===k))) throw Error("Review the exact selection and both permissions.");
  value.used=true;
  const provider=fictionalGmail(value.unavailable);
  let saved=0,held=0;
  for (const key of keys) {
    check();
    const person=await selectedPerson(id);
    const row=value.rows.find(r=>r.candidate.providerKey===key)!;
    const basis={...row,expectedPersonLabel:value.label};
    const ready=await inspectPersonGmailMemory(basis);
    if (ready.kind!=="ready" || person.gmailMemoryRevision!==row.scope.memoryRevision) {held++;continue;}
    check();
    const reader={profile:provider.profile,message:async(account:string,messageId:string,format:"metadata"|"full")=>{
      check(); return provider.message(account,messageId,format);
    }};
    const content=await retrievePersonImportContent(row.scope.mailboxAddress,row.scope,[row.candidate],reader);
    check();
    if (!content.messages.length) {held++;continue;}
    const result=await savePersonGmailMemory({...basis,extraction:{durableFacts:fictionalMailObservation(content.messages[0])}},check);
    if(result.kind==="saved") saved++;else held++;
  }
  await closeFictionalReview("gmail");
  revalidatePath("/relationships/"+id);
  return {saved,held};
}
export async function cancelFictionalMail() {await closeFictionalReview("gmail");}

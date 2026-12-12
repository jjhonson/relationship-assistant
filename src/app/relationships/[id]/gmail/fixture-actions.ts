"use server";

import {authoredNoteEligible} from "@/lib/authored-note";
import {relationshipMemoryVersion} from "@/lib/relationship-memory-version";
import type {PersonImportMemoryInput} from "@/lib/gmail/person-import-memory";
import { randomUUID } from "node:crypto";
import { mailboxGrantReader,type MailboxGrant } from "@/lib/gmail/mailbox-grant";
import { revalidatePath } from "next/cache";
import { requireFictionalOrigin } from "@/lib/fictional-review";
import { newFictionalReview,getFictionalReview,closeFictionalReview } from "@/lib/fictional-review";
import { selectAcrossMailboxes,type AccountMessage } from "@/lib/gmail/combined-selection";
import { retrievePersonImportContent } from "@/lib/gmail/person-import-content";
import { matchesAttendee } from "@/lib/granola/meeting";
import { listRelationships,inspectPersonGmailMemory,saveReviewedMailBatch } from "@/lib/relationship-store";
import { fictionalGmail,fictionalMailboxes,fictionalMailObservation } from "../../../../../fixtures/connected-gmail";

type Review={id:string;label:string;unavailable:string;rows:AccountMessage[];grants:MailboxGrant[];used:boolean;revision:string;proposals?:PersonImportMemoryInput[]};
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
  const grants:MailboxGrant[]=scopes.map(scope=>({purpose:"person-correspondence",scope,epoch:randomUUID(),expires:Date.now()+600000}));
  const provider=fictionalGmail(unavailable);
  const readers=new Map(grants.map(grant=>[grant.scope.mailboxAddress,mailboxGrantReader(grant,()=>grant,provider)]));
  const result=await selectAcrossMailboxes(scopes,(scope,limit)=>readers.get(scope.mailboxAddress)!.headers(scope,limit),person.sources.flatMap(s=>s.gmailImport?.providerKey??[]));
  const handle=await newFictionalReview<Review>("gmail",{id,label:person.personLabel,unavailable,rows:result.candidates,grants,used:false,revision:relationshipMemoryVersion(person)});
  return {handle,accounts:result.accounts,held:result.held,rows:result.candidates.map(({scope,candidate})=>({
    account:scope.mailboxAddress,key:candidate.providerKey,id:candidate.messageId,day:candidate.observedAt.slice(0,10),
    subject:candidate.reviewSubject,direction:candidate.direction}))};
}
export async function prepareFictionalMail(id:string,handle:string,keys:string[],read:boolean,interpret:boolean) {
  const {value,check}=await getFictionalReview<Review>("gmail",handle);
  if (value.used || value.id!==id || read!==true || interpret!==true || !Array.isArray(keys) || !keys.length ||
      keys.length>5 || new Set(keys).size!==keys.length || keys.some(k=>!value.rows.some(r=>r.candidate.providerKey===k))) throw Error("Review the exact selection and both permissions.");
  value.used=true;
  const provider=fictionalGmail(value.unavailable);
  const proposals:PersonImportMemoryInput[]=[];
  let held=0;
  for (const key of keys) {
    check();
    const person=await selectedPerson(id);
    const row=value.rows.find(r=>r.candidate.providerKey===key)!;
    const basis={...row,expectedPersonLabel:value.label};
    const ready=await inspectPersonGmailMemory(basis);
    if (ready.kind!=="ready" || person.gmailMemoryRevision!==row.scope.memoryRevision) {held++;continue;}
    check();
    const grant=value.grants.find(g=>g.scope.mailboxAddress===row.scope.mailboxAddress);
    if(!grant) throw Error("Mailbox permission changed.");
    const reader=mailboxGrantReader(grant,()=>check().grants.find(g=>g.epoch===grant.epoch)??null,provider,[row.candidate.messageId],read);
    const content=await retrievePersonImportContent(row.scope.mailboxAddress,row.scope,[row.candidate],reader);
    check();
    if (!content.messages.length) {held++;continue;}
    reader.check();
    proposals.push({...basis,extraction:{durableFacts:fictionalMailObservation(content.messages[0])}});
  }
  check().proposals = proposals;
  return {held,rows:proposals.map(({candidate,scope,extraction})=>({
    key:candidate.providerKey, account:scope.mailboxAddress, subject:candidate.reviewSubject,
    day:candidate.observedAt.slice(0,10), facts:extraction.durableFacts.map(f=>f.value),
  }))};
}

export async function keepFictionalMail(id:string,handle:string,keys:string[],changes:{key:string;index:number;wording:string|null}[]=[],ownerNote="") {
  const {value,check}=await getFictionalReview<Review>("gmail",handle);
  if (value.id !== id || !Array.isArray(keys) || !keys.length || keys.length > 5 ||
      new Set(keys).size !== keys.length || !value.proposals) throw Error("Review your selected additions.");
  if (!Array.isArray(changes) || changes.length>200 || new Set(changes.map(c=>JSON.stringify([c.key,c.index]))).size!==changes.length ||
      changes.some(c=>!keys.includes(c.key) || !Number.isSafeInteger(c.index) || c.index<0 ||
        c.index>=(value.proposals!.find(p=>p.candidate.providerKey===c.key)?.extraction.durableFacts.length ?? 0) ||
        (c.wording!==null && (typeof c.wording!=="string" || c.wording.length>500 || !authoredNoteEligible(c.wording))))) throw Error("Check the selected claims and your wording.");
  if (typeof ownerNote!=="string" || ownerNote.length>500 || (ownerNote.trim() && !authoredNoteEligible(ownerNote))) throw Error("Enter your own brief note.");
  const selected=keys.map(key=>{
    const row=value.proposals!.find(p=>p.candidate.providerKey===key);
    if (!row) throw Error("The proposed addition changed.");
    const corrections:{original:string;wording:string}[]=[];
    const durableFacts=row.extraction.durableFacts.filter((fact,index)=>{
      const change=changes.find(c=>c.key===key && c.index===index);
      if (change?.wording) corrections.push({original:fact.value,wording:change.wording});
      return !change;
    });
    return {...row,extraction:{...row.extraction,durableFacts},corrections};
  });
  const checks=selected.map(p=>{
    const grant=value.grants.find(g=>g.scope.mailboxAddress===p.scope.mailboxAddress);
    if (!grant) throw Error("Mailbox permission changed.");
    return mailboxGrantReader(grant,()=>check().grants.find(g=>g.epoch===grant.epoch)??null,fictionalGmail(value.unavailable)).check;
  });
  const saved=await saveReviewedMailBatch(id,value.revision,selected,()=>checks.forEach(assert=>assert()),ownerNote.trim());
  await closeFictionalReview("gmail");
  revalidatePath("/relationships/"+id);
  return saved;
}

export async function revokeFictionalMailbox(handle:string,account:string) {
  const {value}=await getFictionalReview<Review>("gmail",handle);
  value.grants=value.grants.filter(grant=>grant.scope.mailboxAddress!==account);
}
export async function cancelFictionalMail() {await closeFictionalReview("gmail");}

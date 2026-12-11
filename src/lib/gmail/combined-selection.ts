import { planPersonImport, representativeMessages, type PersonImportCandidate,type PersonImportScope } from "./person-import";
import type { BoundedMetadataResult } from "./pilot-metadata";

type HeaderReader=(scope:PersonImportScope,limit:number)=>Promise<BoundedMetadataResult>;
export type AccountMessage={scope:PersonImportScope;candidate:PersonImportCandidate};
export async function selectAcrossMailboxes(scopes:PersonImportScope[],read:HeaderReader,imported:string[]=[]) {
  if (!scopes.length || scopes.length>2 || new Set(scopes.map(s=>s.mailboxAddress)).size!==scopes.length ||
      scopes.some(s=>s.personId!==scopes[0].personId || JSON.stringify(s.confirmedAddresses)!==JSON.stringify(scopes[0].confirmedAddresses))) {
    throw Error("Choose one person and distinct approved accounts.");
  }
  const limit=Math.floor(40/scopes.length);
  const rows:AccountMessage[]=[], accounts:{address:string;scanned:number;coverage:"sample"|"partial"|"unavailable"}[]=[];
  for (const scope of scopes) {
    try {
      const batch=await read(scope,limit);
      if (batch.messages.length>limit) throw Error("Header limit exceeded.");
      const plan=planPersonImport(scope,batch);
      rows.push(...plan.candidates.map(candidate=>({scope,candidate})));
      accounts.push({address:scope.mailboxAddress,scanned:plan.scannedCount,coverage:plan.moreAvailable?"partial":"sample"});
    } catch {accounts.push({address:scope.mailboxAddress,scanned:0,coverage:"unavailable"});}
  }
  // The existing grants do not include a cross-mailbox identity for a message.
  // Hold possible mirrors on both sides; a matching subject cannot merge them.
  const groups=Map.groupBy(rows,({candidate:c})=>JSON.stringify([c.observedAt,c.direction,c.contactAddress,c.reviewSubject]));
  const held=Array.from(groups.values()).filter(g=>new Set(g.map(r=>r.scope.mailboxAddress)).size>1).flat();
  const excluded=new Set([...imported,...held.map(r=>r.candidate.providerKey)]);
  const eligible=rows.filter(r=>!excluded.has(r.candidate.providerKey));
  const byKey=new Map(eligible.map(r=>[r.candidate.providerKey,r]));
  const candidates=representativeMessages(eligible.map(({scope,candidate})=>({...candidate,
    threadId:scope.mailboxAddress+"/"+candidate.threadId})),scopes[0],5).map(c=>byKey.get(c.providerKey)!);
  return {accounts,candidates,held:held.map(r=>({account:r.scope.mailboxAddress,messageId:r.candidate.messageId}))};
}

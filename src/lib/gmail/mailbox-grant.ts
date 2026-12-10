import {normalizePersonImportScope,type PersonImportScope} from "./person-import";
import type {BoundedMetadataResult} from "./pilot-metadata";
import type {GmailMessage} from "./pilot-content";

export type MailboxGrant={purpose:"person-correspondence";scope:PersonImportScope;epoch:string;expires:number};
type Transport={
  headers:(scope:PersonImportScope,limit:number)=>Promise<BoundedMetadataResult>;
  profile:(account:string)=>Promise<string>;
  message:(account:string,id:string,format:"full"|"metadata")=>Promise<GmailMessage>;
};

// One account authority, one verified correspondent and one operation. This
// adapter has no OAuth issuer, credentials or default network transport.
export function mailboxGrantReader(grant:MailboxGrant,current:()=>MailboxGrant|null,transport:Transport,
    selected:readonly string[]=[],allowBodies=false) {
  const binding=JSON.stringify(normalizePersonImportScope(grant.scope));
  const account=grant.scope.mailboxAddress;
  function check() {
    const live=current();
    if(!live || live.purpose!=="person-correspondence" || !grant.epoch || live.epoch!==grant.epoch ||
        !Number.isFinite(grant.expires) || !Number.isFinite(live.expires) || Date.now()>=Math.min(grant.expires,live.expires) ||
        JSON.stringify(normalizePersonImportScope(live.scope))!==binding) throw Error("Mailbox permission changed.");
  }
  let headersUsed=false;
  const bodies=new Set<string>(),reviewedMetadata=new Set<string>();
  return {check,
    async headers(scope:PersonImportScope,limit:number) {
      check();
      if(headersUsed || !Number.isInteger(limit) || limit<1 || limit>40 || JSON.stringify(normalizePersonImportScope(scope))!==binding) throw Error("Mailbox header scope changed.");
      headersUsed=true;
      const page=await transport.headers(scope,limit);
      check();
      if(page.messages.length>limit) throw Error("Mailbox header limit exceeded.");
      return page;
    },
    async profile(mailbox:string){
      check();if(mailbox!==account) throw Error("Wrong mailbox.");
      const profile=await transport.profile(account);
      check();if(profile!==account) throw Error("Wrong mailbox identity.");
      return profile;
    },
    async message(mailbox:string,id:string,format:"full"|"metadata"){
      check();
      if(mailbox!==account || selected.length>5 || !selected.includes(id) || !allowBodies ||
          !["metadata","full"].includes(format) || bodies.has(id) || (format==="full" && !reviewedMetadata.has(id))) throw Error("Message selection changed.");
      if(format==="full") bodies.add(id);
      const message=await transport.message(account,id,format);
      check();
      if(message.id!==id) throw Error("Message identity changed.");
      if(format==="metadata") reviewedMetadata.add(id);
      return message;
    }
  };
}

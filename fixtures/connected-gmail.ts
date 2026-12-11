import type { GmailMessage } from "../src/lib/gmail/pilot-content";
import type { PersonImportScope } from "../src/lib/gmail/person-import";
import type { PersonImportMessage } from "../src/lib/gmail/person-import-content";
import type { InteractionExtraction } from "../src/lib/relationship-record";

export const fictionalMailboxes=["studio@example.test","archive@example.test"];
const rows=[
  ["studio@example.test","s1","planning","2026-12-02","Listening workshop","received","I teach pairs of listeners to compare notes before we show them the pictures."],
  ["studio@example.test","mirror","logistics","2026-09-25","Studio session","received","Friday afternoon is possible."],
  ["archive@example.test","s1","ferry","2021-04-22","Recording the ferry crossing","received","I used to repair the windshields on our ferry microphones."],
  ["archive@example.test","s2","ferry","2021-04-23","Re: Recording the ferry crossing","sent","I remember the little felt screens we made for the harbor microphones."],
  ["archive@example.test","copy","logistics","2026-09-25","Studio session","received","Friday afternoon is possible."],
  ["archive@example.test","noise","invitation","2026-12-01","Invitation: Studio session","received","Calendar invitation."],
];
function header(row:string[]) {
  const [account,id,threadId,day,subject,direction]=row, sent=direction==="sent";
  return {id,threadId,internalDate:String(Date.parse(day+"T18:00:00Z")),labelIds:sent?["SENT"]:["INBOX"],sizeEstimate:512,
    payload:{headers:[{name:"From",value:sent?account:"rowan@example.test"},{name:"To",value:sent?"rowan@example.test":account},{name:"Subject",value:subject}]}};
}
export function fictionalGmail(unavailable:string) {
  function available(account:string) {
    if (!fictionalMailboxes.includes(account) || account===unavailable) throw Error("Fictional account unavailable.");
  }
  return {
    headers:async(scope:PersonImportScope,limit:number)=>{
      available(scope.mailboxAddress);
      const messages=rows.filter(r=>r[0]===scope.mailboxAddress).map(header);
      return {messages:messages.slice(0,limit),truncated:messages.length>limit};
    },
    profile:async(account:string)=>{available(account);return account;},
    message:async(account:string,id:string,format:"full"|"metadata")=>{
      available(account);
      const row=rows.find(r=>r[0]===account && r[1]===id);
      if (!row) throw Error("Missing selected message.");
      const message:GmailMessage=header(row);
      if (format==="full") message.payload={...message.payload,mimeType:"text/plain",body:{data:Buffer.from(row[6]+"\n-- \nFictional signature").toString("base64url")}};
      return message;
    },
  };
}
export function fictionalMailObservation(message:PersonImportMessage):InteractionExtraction["durableFacts"] {
  if (message.body===rows[0][6]) return [{existingFactId:"",category:"Work",label:"Workshop practice",value:"Pairs compare listening notes before seeing pictures"}];
  if (message.body===rows[2][6]) return [{existingFactId:"",category:"Work",label:"Earlier recording work",value:"Repaired ferry microphone windshields"}];
  return [];
}

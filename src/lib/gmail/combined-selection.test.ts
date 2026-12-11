import {expect,it,vi} from "vitest";
import {fictionalGmail,fictionalMailboxes,fictionalMailObservation} from "../../../fixtures/connected-gmail";
import {selectAcrossMailboxes} from "./combined-selection";
import {retrievePersonImportContent} from "./person-import-content";
const scopes=fictionalMailboxes.map(mailboxAddress=>({personId:"rowan",mailboxAddress,confirmedAddresses:["rowan@example.test"]}));
it("allocates one header budget, holds possible mirrors, keeps mailbox ID collisions distinct",async()=>{
  const provider=fictionalGmail(""), headers=vi.fn(provider.headers), result=await selectAcrossMailboxes(scopes,headers);
  expect(headers.mock.calls.map(([,limit])=>limit)).toEqual([20,20]);
  expect(result.held.map(h=>h.messageId)).toEqual(["mirror","copy"]);
  expect(result.candidates.map(r=>r.candidate.messageId)).toEqual(["s1","s2","s1"]);
  const historical=result.candidates[0];
  const reader={profile:provider.profile,message:vi.fn(provider.message)};
  const content=await retrievePersonImportContent(historical.scope.mailboxAddress,historical.scope,[historical.candidate],reader);
  expect(reader.message.mock.calls.map(c=>c.slice(1))).toEqual([["s1","metadata"],["s1","full"]]);
  expect(content.messages[0].body).not.toMatch(/signature/);
  expect(fictionalMailObservation(content.messages[0])[0].value).toBe("Repaired ferry microphone windshields");
  expect((await selectAcrossMailboxes(scopes,headers,[historical.candidate.providerKey])).candidates).toHaveLength(2);
  await expect(retrievePersonImportContent(scopes[0].mailboxAddress,scopes[0],[historical.candidate],reader)).rejects.toThrow();
});
it("shows incomplete coverage, excludes noise, and rejects oversize samples before selection",async()=>{
  const provider=fictionalGmail(scopes[1].mailboxAddress);
  const partial=await selectAcrossMailboxes(scopes,provider.headers);
  expect(partial.accounts[1].coverage).toBe("unavailable");
  expect(partial.candidates.every(c=>c.scope.mailboxAddress===scopes[0].mailboxAddress)).toBe(true);
  const oversized=await selectAcrossMailboxes(scopes,async()=>({messages:Array(21).fill({id:"x"}),truncated:false}));
  expect(oversized.candidates).toEqual([]);
  expect(oversized.accounts.every(a=>a.coverage==="unavailable")).toBe(true);
  await expect(selectAcrossMailboxes([scopes[0],scopes[0]],provider.headers)).rejects.toThrow();
});

it("limits 40 eligible headers from two accounts to five total representatives",async()=>{
  const header=vi.fn(async(scope:typeof scopes[number],limit:number)=>{
    const archive=scope.mailboxAddress===scopes[1].mailboxAddress;
    const messages=Array.from({length:limit},(_,i)=>({id:"message-"+i,threadId:"exchange-"+Math.floor(i/2),
      internalDate:String(Date.UTC(archive?2021:2026,0,i+1,12)),labelIds:[],payload:{headers:[
        {name:"From",value:"rowan@example.test"},{name:"To",value:scope.mailboxAddress},{name:"Subject",value:"Workshop recording"}]}}));
    return {messages,truncated:true};
  });
  const result=await selectAcrossMailboxes(scopes,header);
  expect(result.accounts.map(a=>[a.scanned,a.coverage])).toEqual([[20,"partial"],[20,"partial"]]);
  expect(result.candidates).toHaveLength(5);
  expect(new Set(result.candidates.map(m=>m.scope.mailboxAddress))).toEqual(new Set(fictionalMailboxes));
});

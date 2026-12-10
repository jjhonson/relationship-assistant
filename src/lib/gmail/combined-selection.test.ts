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

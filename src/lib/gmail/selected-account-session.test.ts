import {randomBytes} from "node:crypto";
import {expect,it,vi} from "vitest";
import {fictionalGmail,fictionalMailboxes} from "../../../fixtures/connected-gmail";
import {prepareAccountTicket,reviewSelectedAccounts,type AccountReview} from "./selected-account-session";
function sample(){
  const secret=randomBytes(32).toString("hex");
  const pending=new Map<string,string>(), epochs=new Map<string,string>();
  const provider=fictionalGmail("");
  const selection=fictionalMailboxes.map((account,index)=>{
    const review:AccountReview={profile:"dataset-a",session:"browser-a",batch:"selection-a",epoch:"issued-"+index,
      until:Date.now()+60_000,scope:{personId:"rowan",confirmedAddresses:["rowan@example.test"],mailboxAddress:account},limit:20};
    const {ticket,nonce}=prepareAccountTicket(review,secret);
    pending.set(nonce,account);epochs.set(account,review.epoch);
    return {review,ticket};
  });
  const vault={
    claim:vi.fn(async(review:AccountReview,nonce:string)=>{
      const account=review.scope.mailboxAddress;
      if (pending.get(nonce)!==account || epochs.get(account)!==review.epoch) return null;
      pending.delete(nonce);return account;
    }),
    current:vi.fn(async(review:AccountReview,handle:string)=>review.scope.mailboxAddress===handle && epochs.get(handle)===review.epoch),
    identity:vi.fn(async(handle:string)=>handle),
    headers:vi.fn(async(handle:string,scope:AccountReview["scope"],limit:number)=>{
      expect(handle).toBe(scope.mailboxAddress);return provider.headers(scope,limit);
    }),
  };
  return {selection,secret,vault,epochs,read:()=>reviewSelectedAccounts(selection,secret,vault)};
}
it("scopes the two nonces, aggregate budget, mirror holds, direction and receipt keys to independent mailbox sessions",async()=>{
  const s=sample(),result=await s.read();
  expect(s.vault.headers.mock.calls.map(c=>c[2])).toEqual([20,20]);
  expect(result.held).toHaveLength(2);
  expect(new Set(result.candidates.map(r=>r.candidate.providerKey)).size).toBe(result.candidates.length);
  expect(result.candidates.every(r=>["sent","received"].includes(r.candidate.direction))).toBe(true);
  expect((await s.read()).candidates).toEqual([]);
  expect(s.vault.headers).toHaveBeenCalledTimes(2);
});
it.each(["swapped","disconnected","expired","other dataset","new browser","wrong identity","new person"])("isolates %s account",async reason=>{
  const s=sample(), a=s.selection[0], b=s.selection[1];
  if(reason==="swapped") a.ticket=b.ticket;
  if(reason==="disconnected") s.epochs.delete(a.review.scope.mailboxAddress);
  if(reason==="expired") a.review.until=Date.now()-1;
  if(reason==="other dataset") {a.review.profile="other";b.review.profile="other";}
  if(reason==="new browser") {a.review.session="other";b.review.session="other";}
  if(reason==="new person") {a.review.scope.personId="other";b.review.scope.personId="other";}
  if(reason==="wrong identity") s.vault.identity.mockResolvedValueOnce("different@example.test");
  const result=await s.read();
  expect(result.accounts[0].coverage).toBe("unavailable");
  expect(s.vault.headers.mock.calls.every(call=>call[0]!==a.review.scope.mailboxAddress)).toBe(true);
  if(["swapped","disconnected","expired","wrong identity"].includes(reason)) expect(result.accounts[1].scanned).toBeGreaterThan(0);
});
it("checks all surviving grants before returning, including revocation during the other worker's lookup",async()=>{
  const s=sample();
  const read=s.vault.headers.getMockImplementation()!;
  s.vault.headers.mockImplementation(async(handle,scope,limit)=>{
    if(handle===fictionalMailboxes[1]) s.epochs.delete(fictionalMailboxes[0]);
    return read(handle,scope,limit);
  });
  await expect(s.read()).rejects.toThrow("unavailable");
});

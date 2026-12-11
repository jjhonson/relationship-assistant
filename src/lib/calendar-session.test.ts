import {createHash} from "node:crypto";
import {afterEach,expect,it,vi} from "vitest";
import {calendarSession} from "./calendar-session";
import {ownedEventScope} from "./google-calendar-request";
import type {PreparationGrant} from "./selected-calendar";

afterEach(()=>vi.useRealTimers());
function example() {
  const grant:PreparationGrant={purpose:"upcoming-preparation-v1",id:"fixture-epoch",revision:1,
    account:"owner@example.test",calendar:"owned-studio",createdAt:new Date().toISOString(),refreshedAt:null,coverage:null,excluded:[]};
  let current:PreparationGrant|null=grant;
  const lease={account:grant.account,ownedCalendar:grant.calendar,scopes:[ownedEventScope],handle:"opaque-first",
    expiresAt:Date.now()+60_000,refreshUntil:Date.now()+3600_000};
  const vault={exchange:vi.fn(async()=>lease),rotate:vi.fn(async()=>({...lease,handle:"opaque-next",expiresAt:Date.now()+60_000})),
    revoke:vi.fn(async()=>{}),read:vi.fn(async()=>Response.json({items:[]}))};
  const session=calendarSession(grant,"browser-a",()=>current,vault);
  const start=session.begin();
  const connect=()=>session.callback("browser-a",start.redirectUri,start.state,"fixture-code");
  return {session,start,connect,vault,lease,grant,replace:(g:PreparationGrant|null)=>{current=g;}};
}
it("binds the one-use callback, checks PKCE, rotates on manual refresh, limits pagination and revokes the current handle",async()=>{
  vi.useFakeTimers();
  const s=example();
  for(const [session,uri,state] of [["other",s.start.redirectUri,s.start.state],["browser-a","http://localhost:3000/cb",s.start.state],
    ["browser-a",s.start.redirectUri,"wrong"]]) await expect(s.session.callback(session,uri,state,"code")).rejects.toThrow();
  expect(s.vault.exchange).not.toHaveBeenCalled();
  await s.connect();
  const [input] = s.vault.exchange.mock.calls[0] as unknown as [{verifier:string}];
  expect(createHash("sha256").update(input.verifier).digest("base64url")).toBe(s.start.codeChallenge);
  await expect(s.connect()).rejects.toThrow();
  vi.setSystemTime(Date.now()+61_000);
  s.vault.read.mockResolvedValueOnce(Response.json({items:[],nextPageToken:"next"}));
  expect((await s.session.manualReview([])).coverage).toBe("complete");
  expect(s.vault.rotate).toHaveBeenCalledWith("opaque-first",expect.any(AbortSignal));
  expect(s.vault.read).toHaveBeenCalledTimes(2);
  expect(s.vault.read).toHaveBeenLastCalledWith("opaque-next",expect.stringContaining("pageToken=next"),expect.any(AbortSignal));
  expect(await s.session.disconnect()).toBe("revoked");
  expect(s.vault.revoke).toHaveBeenCalledWith("opaque-next",expect.any(AbortSignal));
  await expect(s.session.manualReview([])).rejects.toThrow();
});
it.each(["wrong account","shared calendar","extra scope","expired callback","stale grant","exchange failure"])("rejects %s",async scenario=>{
  vi.useFakeTimers();const s=example();
  if(scenario==="wrong account") s.lease.account="other@example.test";
  if(scenario==="shared calendar") s.lease.ownedCalendar="shared";
  if(scenario==="extra scope") s.lease.scopes.push("another");
  if(scenario==="expired callback") vi.setSystemTime(Date.now()+601_000);
  if(scenario==="stale grant") s.replace({...s.grant,revision:2});
  if(scenario==="exchange failure") s.vault.exchange.mockRejectedValue(Error("sensitive upstream detail"));
  await expect(s.connect()).rejects.toThrow("Owned-calendar review unavailable");
  await expect(s.session.manualReview([])).rejects.toThrow();
  expect(s.vault.read).not.toHaveBeenCalled();
});
it("discards stale consent during exchange and during a page read",async()=>{
  const s=example();s.vault.exchange.mockImplementationOnce(async()=>{s.replace(null);return s.lease;});
  await expect(s.connect()).rejects.toThrow();
  const t=example();await t.connect();
  t.vault.read.mockImplementationOnce(async()=>{t.replace(null);return Response.json({items:[]});});
  await expect(t.session.manualReview([])).rejects.toThrow();
});
it("fails closed on malformed, oversized, stalled and repeated pages; another manual read can retry",async()=>{
  vi.useFakeTimers();const s=example();await s.connect();
  for(const reply of [new Response("bad"),Response.json({items:[null]}),Response.json({items:[{id:"one",description:"unexpected field"}]}),Response.json({items:[],nextPageToken:3}),
    Response.json({items:[{id:"x".repeat(66000)}]})]){
    s.vault.read.mockResolvedValueOnce(reply);
    expect(await s.session.manualReview([])).toMatchObject({coverage:"partial",rows:[]});
  }
  s.vault.read.mockImplementationOnce(()=>new Promise(()=>{}));
  const stalled=s.session.manualReview([]);
  await vi.advanceTimersByTimeAsync(8001);
  expect((await stalled).coverage).toBe("partial");
  s.vault.read.mockImplementation(async()=>Response.json({items:[],nextPageToken:"again"}));
  expect((await s.session.manualReview([])).coverage).toBe("truncated");
});
it("expires refresh authority, refuses retry of ambiguous rotation and disables locally before failed upstream revocation",async()=>{
  vi.useFakeTimers();const s=example();await s.connect();
  vi.setSystemTime(s.lease.expiresAt);
  s.vault.rotate.mockRejectedValue(Error("unknown"));
  await expect(s.session.manualReview([])).rejects.toThrow();
  await expect(s.session.manualReview([])).rejects.toThrow();
  expect(s.vault.rotate).toHaveBeenCalledOnce();
  const t=example();await t.connect();vi.setSystemTime(t.lease.refreshUntil);
  await expect(t.session.manualReview([])).rejects.toThrow();
  t.vault.revoke.mockRejectedValue(Error());
  expect(await t.session.disconnect()).toBe("upstream-unconfirmed");
  await expect(t.session.manualReview([])).rejects.toThrow();
});

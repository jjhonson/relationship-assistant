import {expect,it,vi} from "vitest";
import {selectedPreviewRecords} from "../../fixtures/selected-preview-records";
import {googleCalendarReader,ownedEventScope,reviewedGoogleCalendarReader} from "./google-calendar-request";
import {reviewCalendar,calendarIdentityCurrent,calendarWhen,calendarFields,type CalendarEvent} from "./selected-calendar";

const now=new Date("2026-10-28T09:00:00Z"),binding={account:"studio@example.test",calendar:"studio"};
const event:CalendarEvent={id:"instance",iCalUID:"opaque",status:"confirmed",summary:"Workshop",
  start:{dateTime:"2026-11-01T01:15:00-07:00",timeZone:"America/Denver"},end:{dateTime:"2026-11-01T02:30:00-07:00"},
  attendees:[{email:binding.account,self:true,responseStatus:"accepted"},{email:"rowan@example.test",responseStatus:"accepted"}]};
const review=(items:CalendarEvent[],people=selectedPreviewRecords())=>reviewCalendar(binding,people,async()=>({items}),now);
it("requests only two bounded pages of selected metadata and reports truncation",async()=>{
  const read=vi.fn(async()=>({items:[event],nextPageToken:"next"}));
  const people=selectedPreviewRecords(), result=await reviewCalendar(binding,people,read,now);
  expect(result).toMatchObject({coverage:"truncated",examined:2});
  expect(result.rows).toHaveLength(1);
  expect(read.mock.calls).toHaveLength(2);
  expect(read.mock.calls[0]).toEqual([{...binding,pageToken:undefined,timeMin:now.toISOString(),timeMax:"2026-11-11T09:00:00.000Z",singleEvents:true,showDeleted:true,maxResults:10,fields:calendarFields}]);
  expect(calendarFields).not.toMatch(/description|attachment|conference|location/);
  expect(result.rows[0].start).toBe("2026-11-01T08:15:00.000Z");
  expect(calendarWhen(result.rows[0])).toContain("1:15");
  expect(JSON.stringify(result.rows)).not.toContain("rowan@example.test");
  expect(calendarIdentityCurrent(result.rows[0],people,"2026-10-28")).toBe(true);
  people[0].identities=[];
  expect(calendarIdentityCurrent(result.rows[0],people,"2026-10-28")).toBe(false);
});
it.each(["private","all-day","tentative","declined","optional","group","omitted","unknown","ambiguous","past","cancelled","unbound owner"])("skips %s",async scenario=>{
  const row=structuredClone(event), people=selectedPreviewRecords();
  if(scenario==="private") row.visibility="private";
  if(scenario==="all-day") row.start={};
  if(scenario==="tentative") row.status="tentative";
  if(scenario==="declined") row.attendees![1].responseStatus="declined";
  if(scenario==="optional") row.attendees![1].optional=true;
  if(scenario==="group") row.attendees!.push({email:"third@example.test"});
  if(scenario==="omitted") row.attendeesOmitted=true;
  if(scenario==="unknown") row.attendees![1].email="alias@example.test";
  if(scenario==="ambiguous") people[1].identities=[...people[0].identities];
  if(scenario==="past") row.start!.dateTime="2026-10-10T08:15:00Z";
  if(scenario==="cancelled") row.status="cancelled";
  if(scenario==="unbound owner") row.attendees![0].email="unknown@example.test";
  expect((await review([row],people)).rows).toEqual([]);
});
it("deduplicates copies, distinguishes recurring instances and withholds conflicts",async()=>{
  const first={...event,recurringEventId:"series",originalStartTime:{dateTime:event.start!.dateTime}};
  const next={...first,id:"next",originalStartTime:{dateTime:"2026-11-08T08:15:00Z"}};
  const result=await review([first,first,next]);
  expect(result.rows).toHaveLength(2);
  const moved={...first,start:{...first.start,dateTime:"2026-11-02T09:15:00Z"},end:{dateTime:"2026-11-02T10:15:00Z"}};
  expect((await review([moved])).rows[0].key).toEqual(result.rows[0].key);
  expect((await review([first,moved])).rows).toEqual([]);
  expect((await reviewCalendar({...binding,calendar:"second"},selectedPreviewRecords(),async()=>({items:[first]}),now)).rows[0].key).toBe(result.rows[0].key);
});
it("builds only a bound read-only events request and refuses extra fields or wider windows",async()=>{
  const get=vi.fn<(request:{account:string;method:"GET";url:string})=>Promise<{items:CalendarEvent[]}>>().mockResolvedValue({items:[event]});
  const reader=googleCalendarReader(binding,get);
  expect((await reviewCalendar(binding,selectedPreviewRecords(),reader,now)).rows).toHaveLength(1);
  const [request]=get.mock.calls[0], url=new URL(request.url);
  expect(request).toMatchObject({account:binding.account,method:"GET"});
  expect(url.origin+url.pathname).toBe("https://www.googleapis.com/calendar/v3/calendars/studio/events");
  expect(Object.fromEntries(url.searchParams)).toEqual({fields:calendarFields,singleEvents:"true",showDeleted:"true",eventTypes:"default",maxResults:"10",timeMin:now.toISOString(),timeMax:"2026-11-11T09:00:00.000Z"});
  const query={...binding,timeMin:now.toISOString(),timeMax:"2026-11-11T09:00:00.000Z",fields:calendarFields,singleEvents:true as const,showDeleted:true as const,maxResults:10 as const};
  for(const changed of [{calendar:"all"},{account:"other"},{fields:"items(description)"},{timeMax:"2027-01-01T00:00:00Z"}])
    expect(()=>reader({...query,...changed})).toThrow(/changed/);
  expect(get).toHaveBeenCalledOnce();
});
it("checks exact account, owned calendar, scope, expiry and revocation on both sides of a mock Google read",async()=>{
  const grant={...binding,id:"fixture-grant",createdAt:now.toISOString(),purpose:"upcoming-preparation-v1" as const,revision:0,refreshedAt:null,coverage:null,excluded:[]};
  const identity={account:binding.account,ownedCalendar:binding.calendar,scopes:[ownedEventScope],expiresAt:Date.now()+60000,grantId:grant.id};
  const get=vi.fn(async()=>({items:[event]}));
  for(const changed of [{grantId:"old"},{account:"other"},{ownedCalendar:"other"},{expiresAt:0},{scopes:[ownedEventScope,"other"]}]){
    const reader=reviewedGoogleCalendarReader(grant,()=>({...identity,...changed}),get);
    expect((await reviewCalendar(binding,[],reader,now)).coverage).toBe("partial");
  }
  expect(get).not.toHaveBeenCalled();
  let active=true;
  const reader=reviewedGoogleCalendarReader(grant,()=>active?identity:null,async()=>{active=false;return {items:[event]};});
  expect(await reviewCalendar(binding,selectedPreviewRecords(),reader,now)).toMatchObject({coverage:"partial",rows:[]});
});
it("reports failed and oversized refreshes as partial",async()=>{
  expect((await reviewCalendar(binding,[],async()=>{throw Error("unavailable");},now)).coverage).toBe("partial");
  expect((await review(Array(11).fill(event))).coverage).toBe("partial");
});

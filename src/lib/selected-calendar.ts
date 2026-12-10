import { createHash } from "node:crypto";
import { matchesAttendee } from "./granola/meeting";
import type { RelationshipRecord } from "./relationship-record";

const dayMs=86400000;
const digest=(parts:string[])=>createHash("sha256").update(JSON.stringify(parts)).digest("hex");
export type CalendarBinding={account:string;calendar:string};
export type CalendarEvent={
  id:string; iCalUID?:string; recurringEventId?:string; originalStartTime?:{dateTime?:string};
  status?:string; visibility?:string; summary?:string; attendeesOmitted?:boolean;
  start?:{dateTime?:string;timeZone?:string}; end?:{dateTime?:string};
  attendees?:{email?:string;self?:boolean;resource?:boolean;optional?:boolean;responseStatus?:string}[];
};
export const calendarFields="nextPageToken,items(id,iCalUID,recurringEventId,originalStartTime/dateTime,status,visibility,summary,start(dateTime,timeZone),end/dateTime,attendeesOmitted,attendees(email,self,optional,resource,responseStatus))";
export type CalendarQuery=CalendarBinding & {timeMin:string;timeMax:string;pageToken?:string;maxResults:10;singleEvents:true;showDeleted:true;fields:string};
export type CalendarReader=(query:CalendarQuery)=>Promise<{items:CalendarEvent[];nextPageToken?:string}>;
export type SelectedEvent=CalendarBinding & {key:string;eventId:string;personId:string;addressHash:string;title:string;start:string;zone:string};
export type PreparationGrant=CalendarBinding & {purpose:"upcoming-preparation-v1";id:string;createdAt:string;revision:number;
  refreshedAt:string|null;coverage:"complete"|"partial"|"truncated"|null;excluded:string[]};
export function freshCalendarCoverage(grant:PreparationGrant,now=Date.now()) {
  const age=grant.refreshedAt ? now-Date.parse(grant.refreshedAt) : Infinity;
  return age>=0 && age<24*3600000 && grant.coverage==="complete";
}
export type CalendarReview={binding:CalendarBinding;rows:SelectedEvent[];coverage:"complete"|"partial"|"truncated";examined:number};
function instant(text?:string) {
  if (!text || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(text)) return NaN;
  return Date.parse(text);
}
function instanceKey(event:CalendarEvent) {
  if (!event.iCalUID || event.iCalUID.length>256) return;
  const origin=event.originalStartTime?.dateTime;
  if ((event.recurringEventId || origin) && !Number.isFinite(instant(origin))) return;
  return digest([event.iCalUID,origin ? new Date(instant(origin)).toISOString() : "single"]);
}
function reviewRow(binding:CalendarBinding,event:CalendarEvent,key:string,people:RelationshipRecord[],now:Date) {
  const start=instant(event.start?.dateTime), end=instant(event.end?.dateTime);
  if (!event.id || event.id.length>256 || event.status!=="confirmed" || !["default","public"].includes(event.visibility??"default") ||
      !Number.isFinite(start) || !(start>now.getTime() && start<now.getTime()+14*dayMs && end>start) ||
      event.attendeesOmitted || event.attendees?.length!==2 || !event.summary?.trim() || event.summary.length>120) return;
  const owner=event.attendees.find(a=>a.self && a.email?.toLowerCase()===binding.account);
  const other=event.attendees.find(a=>!a.self);
  if (!owner || !other?.email || event.attendees.some(a=>a.resource || a.optional || a.responseStatus!=="accepted")) return;
  const address=other.email.toLowerCase();
  const exact=people.filter(p=>matchesAttendee(p,address,now.toISOString().slice(0,10)));
  if (exact.length!==1 || exact[0].disposition!=="Relationship worth managing" || exact[0].personLabelAuthority==="inferred-unverified") return;
  const zone=event.start?.timeZone || "UTC";
  try {new Intl.DateTimeFormat("en",{timeZone:zone});} catch {return;}
  return {...binding,key,eventId:event.id,personId:exact[0].id,addressHash:digest([address]),title:event.summary.trim(),start:new Date(start).toISOString(),zone};
}

export async function reviewCalendar(binding:CalendarBinding, people:RelationshipRecord[], read:CalendarReader, now=new Date()):Promise<CalendarReview> {
  const rows=new Map<string,SelectedEvent|undefined>();
  let pageToken:string|undefined, examined=0;
  let coverage:CalendarReview["coverage"]="complete";
  for(let page=0;page<2;page++){
    try {
      const result=await read({...binding,timeMin:now.toISOString(),timeMax:new Date(+now+14*dayMs).toISOString(),
        singleEvents:true,showDeleted:true,fields:calendarFields,maxResults:10,pageToken});
      if (!Array.isArray(result.items) || result.items.length>10) throw Error("Invalid page size.");
      for (const event of result.items) {
        examined++;
        const key=instanceKey(event);
        if (!key) continue;
        const next=reviewRow(binding,event,key,people,now);
        if (!rows.has(key)) rows.set(key,next);
        else if (JSON.stringify(rows.get(key))!==JSON.stringify(next)) rows.set(key,undefined);
      }
      if (!result.nextPageToken) break;
      if (page===1 || result.nextPageToken===pageToken) {coverage="truncated"; break;}
      pageToken=result.nextPageToken;
    } catch {coverage="partial"; break;}
  }
  return {binding,coverage,examined,rows:Array.from(rows.values()).filter((r):r is SelectedEvent=>!!r)};
}

export function calendarIdentityCurrent(row:SelectedEvent,people:RelationshipRecord[],today:string) {
  const person=people.find(p=>p.id===row.personId);
  if (!person || person.disposition!=="Relationship worth managing" || person.personLabelAuthority==="inferred-unverified") return false;
  const emails=[...person.identities.filter(i=>i.confirmed).map(i=>i.value),...person.sources.flatMap(s=>
    [s.contactAssertion,...(s.contactAssertions??[])].flatMap(a=>a?.field==="Email"?[a.value]:[]))];
  return emails.some(value=>{
    const address=value.trim().toLowerCase();
    return digest([address])===row.addressHash && matchesAttendee(person,address,today) &&
      !people.some(p=>p.id!==person.id && matchesAttendee(p,address,today));
  });
}
export function calendarWhen(row:SelectedEvent) {
  return new Intl.DateTimeFormat("en-US",{timeZone:row.zone,dateStyle:"medium",timeStyle:"short"}).format(new Date(row.start))+" · "+row.zone;
}

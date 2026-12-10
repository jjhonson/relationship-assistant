import { calendarFields, type PreparationGrant, type CalendarBinding, type CalendarEvent, type CalendarReader } from "./selected-calendar";

export const ownedEventScope="https://www.googleapis.com/auth/calendar.events.owned.readonly";
type CalendarReadIdentity={account:string;ownedCalendar:string;scopes:readonly string[];expiresAt:number;grantId:string};
// The caller must verify ownership and token identity independently. Production
// has no issuer or transport. This contract is exercised with injected replies.
export function reviewedGoogleCalendarReader(grant:PreparationGrant,current:()=>CalendarReadIdentity|null,
  get:Parameters<typeof googleCalendarReader>[1]):CalendarReader {
  function requireRead() {
    const identity=current();
    if (grant.purpose!=="upcoming-preparation-v1" || !identity || identity.grantId!==grant.id ||
        identity.account!==grant.account || identity.ownedCalendar!==grant.calendar ||
        !Number.isFinite(identity.expiresAt) || identity.expiresAt<=Date.now() ||
        identity.scopes.length!==1 || identity.scopes[0]!==ownedEventScope) throw Error("Owned-calendar read permission is unavailable.");
  }
  return googleCalendarReader(grant,async request=>{
    requireRead();
    const page=await get(request);
    requireRead();
    return page;
  });
}

// No token, OAuth client, fetch implementation or production construction site.
// The binding is supplied by the selected account/calendar review.
export function googleCalendarReader(binding:CalendarBinding,
  get:(request:{account:string;method:"GET";url:string})=>Promise<{items:CalendarEvent[];nextPageToken?:string}>):CalendarReader {
  return query=>{
    const window=Date.parse(query.timeMax)-Date.parse(query.timeMin);
    if (!(window>0 && window<=14*86400000) || query.fields!==calendarFields || (query.pageToken?.length??0)>1024 ||
        query.account!==binding.account || query.calendar!==binding.calendar || !binding.calendar ||
        query.maxResults!==10 || !query.singleEvents || !query.showDeleted) throw Error("Calendar request changed.");
    const params=new URLSearchParams({timeMin:query.timeMin,timeMax:query.timeMax,fields:query.fields,
      singleEvents:"true",showDeleted:"true",eventTypes:"default",maxResults:"10"});
    if(query.pageToken) params.set("pageToken",query.pageToken);
    return get({account:binding.account,method:"GET",url:"https://www.googleapis.com/calendar/v3/calendars/"+
      encodeURIComponent(binding.calendar)+"/events?"+params});
  };
}

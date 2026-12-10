import { calendarFields, type CalendarBinding, type CalendarEvent, type CalendarReader } from "./selected-calendar";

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

import type { CalendarBinding,CalendarEvent,CalendarReader } from "../src/lib/selected-calendar";
export const calendarAccount="studio@example.test";
export function fictionalCalendar(binding:CalendarBinding,scenario:string,seededAt:string):CalendarReader {
  if (binding.account!==calendarAccount || !["studio","workshops"].includes(binding.calendar) ||
      !["original","rescheduled","cancelled","partial","two meetings"].includes(scenario)) throw Error("Choose a fictional calendar and schedule.");
  const day=seededAt.slice(0,10);
  const at=(days:number,hour:number)=>new Date(Date.parse(day+"T00:00:00Z")+days*86400000+hour*3600000).toISOString();
  return async q=>{
    if(q.account!==binding.account || q.calendar!==binding.calendar) throw Error("Calendar binding changed.");
    const days=scenario==="rescheduled"?4:2;
    const event:CalendarEvent={id:binding.calendar+"-studio-day",iCalUID:"studio-session@example.test",summary:"Listening workshop planning",
      status:scenario==="cancelled"?"cancelled":"confirmed",start:{dateTime:at(days,17),timeZone:"America/Denver"},end:{dateTime:at(days,18)},
      attendees:[{self:true,email:calendarAccount,responseStatus:"accepted"},{email:"rowan@example.test",responseStatus:"accepted"}]};
    if (scenario==="partial") throw Error("Fictional calendar unavailable.");
    const other:CalendarEvent={...event,id:"studio-evening",iCalUID:"studio-evening@example.test",summary:"Recording equipment review",start:{dateTime:at(5,2),timeZone:"America/Denver"},end:{dateTime:at(5,3)}};
    const garden:CalendarEvent={...other,id:"garden",iCalUID:"garden@example.test",summary:"Planning accessible recording stations for the community garden workshop and its neighborhood listening walk",start:{dateTime:at(6,17),timeZone:"America/Denver"},end:{dateTime:at(6,18)},attendees:[event.attendees![0],{email:"garden@example.test",responseStatus:"accepted"}]};
    return {items:[event,...(scenario==="two meetings"?[other,garden]:[]),{...event,id:"hidden",iCalUID:"hidden",visibility:"private",summary:undefined},
      {...event,id:"unknown",iCalUID:"unresolved",attendees:[event.attendees![0],{email:"shared@example.test",responseStatus:"accepted"}]}]};
  };
}

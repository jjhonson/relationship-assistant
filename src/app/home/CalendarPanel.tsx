"use client";

import { useState,useTransition } from "react";
import { closeCalendarReview, disconnectSelectedCalendar, refreshSelectedCalendar, saveSelectedCalendar } from "./calendar-actions";

export default function CalendarPanel() {
  const [review,setReview]=useState<Awaited<ReturnType<typeof refreshSelectedCalendar>>>();
  const [notice,setNotice]=useState(""), [busy,start]=useTransition();
  function act(operation:()=>Promise<void>) {
    setNotice("");
    start(async()=>{try {await operation();} catch {setReview(undefined);setNotice("The review changed or expired. Refresh before selecting a meeting.");}});
  }
  return <details className="ra-tile p-4"><summary>Review a fictional calendar</summary>
    <form action={form=>act(async()=>{
      setReview(undefined);
      setReview(await refreshSelectedCalendar(String(form.get("account")),String(form.get("calendar")),String(form.get("schedule"))));
    })} className="grid gap-2 mt-3">
      <label>Account <select required name="account" defaultValue=""><option disabled value="">Choose account</option><option>studio@example.test</option></select></label>
      <label>Calendar <select required name="calendar" defaultValue=""><option disabled value="">Choose calendar</option><option>studio</option><option>workshops</option></select></label>
      <label>Fictional schedule <select name="schedule"><option>original</option><option>rescheduled</option><option>cancelled</option><option>partial</option></select></label>
      <button className="ra-inline-link underline justify-self-start" disabled={busy}>Refresh next 14 days</button>
    </form>
    {review && <div className="mt-3 space-y-2"><p role="status">{review.coverage} coverage · {review.examined} event headers checked</p>
      {review.rows.map(row=><div key={row.key}><p>{row.title} · {row.person}</p><p>{new Intl.DateTimeFormat("en-US",{timeZone:row.zone,dateStyle:"medium",timeStyle:"short"}).format(new Date(row.when))} · {row.zone}</p>
        <button className="underline" disabled={busy || review.coverage!=="complete"} onClick={()=>act(async()=>{await saveSelectedCalendar(review.handle,row.key);setReview(undefined);setNotice("Upcoming meeting saved for preparation.");})}>Use this planned meeting for preparation</button></div>)}
      {!review.rows.length && <p>No eligible meetings in the reviewed headers.</p>}
      <button className="underline" disabled={busy} onClick={()=>act(async()=>{await closeCalendarReview();setReview(undefined);})}>Cancel review</button></div>}
    <p role="status">{notice}</p>
    <button className="text-sm underline mt-3" disabled={busy} onClick={()=>act(async()=>{await disconnectSelectedCalendar();setReview(undefined);setNotice("Disconnected and removed reviewed calendar plans.");})}>Disconnect and remove calendar plans</button>
  </details>;
}

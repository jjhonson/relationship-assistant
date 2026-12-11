"use client";

import InterfaceIcon from "../InterfaceIcon";
import {useState,useTransition} from "react";
import type {PreparationGrant} from "@/lib/selected-calendar";
import {cancelCalendarPermission,connectCalendarForPreparation,disconnectConnectedCalendar,refreshConnectedCalendar,reviewCalendarPermission} from "./calendar-actions";

export default function CalendarPanel({grant,expired}:{grant:Pick<PreparationGrant,"id"|"revision"|"account"|"refreshedAt"|"coverage">|null;expired:boolean}) {
  const [handle,setHandle]=useState(""),[approve,setApprove]=useState(false),[scenario,setScenario]=useState("original");
  const [notice,setNotice]=useState(""),[busy,start]=useTransition();
  function act(fn:()=>Promise<void>) {
    setNotice("");
    start(async()=>{try {await fn();} catch {setHandle("");setApprove(false);setNotice("The calendar review changed. Reopen settings and try again.");}});
  }
  const needsRefresh=grant && (expired || grant.coverage!=="complete");
  return <><details className="ra-calendar-settings"><summary><InterfaceIcon name="calendar"/><span>Calendar settings</span></summary><div className="ra-calendar-settings-body">
    {!grant && !handle && <button disabled={busy} className="ra-inline-link underline justify-self-start" onClick={()=>act(async()=>{setHandle(await reviewCalendarPermission());setApprove(false);})}>Connect fictional studio calendar</button>}
    {!grant && handle && <>
      <p>Use the studio calendar owned by studio@example.test to prepare for upcoming conversations. Each manual refresh checks up to 20 headers over 14 days. Only confirmed one-to-one meetings with someone in People qualify.</p>
      <p>Keep the meeting title, person, time and source in this preview until you refresh or disconnect. Coverage expires after 24 hours. Existing snapshots can retain earlier receipts.</p>
      <label><input type="checkbox" checked={approve} onChange={e=>setApprove(e.target.checked)}/> Allow this calendar to show upcoming conversations when I refresh.</label>
      <div><button disabled={!approve || busy} className="ra-inline-link underline" onClick={()=>act(async()=>{
        const id=await connectCalendarForPreparation(handle,approve);setHandle("");setApprove(false);
        await refreshConnectedCalendar(id,0);
      })}>Connect and refresh</button>{" · "}<button disabled={busy} className="underline" onClick={()=>act(async()=>{await cancelCalendarPermission();setHandle("");setApprove(false);})}>Cancel</button></div>
    </>}
    {grant && <><p>Fictional studio calendar · {grant.account}</p>
      <p role="status">{!grant.refreshedAt?"Ready for your first refresh.":expired?"Coverage expired. Refresh to check upcoming meetings.":grant.coverage!=="complete"?"Incomplete coverage. Refresh to check upcoming meetings.":"Checked the next 14 days."}</p>
      <div><button disabled={busy} className="ra-inline-link underline" onClick={()=>act(async()=>{await refreshConnectedCalendar(grant.id,grant.revision,scenario);})}>Refresh upcoming conversations</button>{" · "}
      <button disabled={busy} className="underline" onClick={()=>act(async()=>{await disconnectConnectedCalendar(grant.id,grant.revision);setScenario("original");setNotice("Disconnected and removed calendar plans.");})}>Disconnect calendar</button></div>
      <details><summary>Fictional testing controls</summary><label>Fictional schedule <select value={scenario} onChange={e=>setScenario(e.target.value)}>
        {["original","rescheduled","cancelled","partial","two meetings"].map(value=><option key={value}>{value}</option>)}</select></label></details>
    </>}
  </div></details>
    {needsRefresh && <div className="ra-calendar-refresh"><span role="status">Refresh your calendar to check upcoming conversations.</span>
      <button disabled={busy} onClick={()=>act(async()=>{await refreshConnectedCalendar(grant.id,grant.revision);setScenario("original");})}>Refresh calendar</button></div>}
    {notice && <p className="ra-calendar-notice" role="status">{notice}</p>}
  </>;
}

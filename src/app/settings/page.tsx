import Link from "next/link";
import { getDatasetMode } from "../../../scripts/dataset-profile.mjs";
import { connectedPreview } from "@/lib/connected-plan";
import { calendarHomeView } from "@/lib/relationship-store";
import CalendarPanel from "../home/CalendarPanel";

export default async function SettingsPage() {
  const personal = getDatasetMode() === "personal";
  const calendar = connectedPreview() ? await calendarHomeView() : null;
  const grant = calendar?.grant;
  return <div className="ra-settings-page">
    <h1 className="ra-display">Settings</h1>
    <section><h2>Workspace</h2><p>{personal ? "Personal alpha · Single owner, private runtime." : "Fictional development · Invented relationships for rehearsal."}</p></section>
    <section><h2>Calendar</h2><p>{calendar ? "Fictional studio calendar. Review permission to show upcoming one-to-one meetings." : "Calendar access is unavailable in this workspace."}</p>
      {calendar && <CalendarPanel grant={grant && {id:grant.id,revision:grant.revision,account:grant.account,refreshedAt:grant.refreshedAt,coverage:grant.coverage} || null} expired={calendar.expired}/>}
    </section>
    <section><h2>Gmail</h2><p>Open a person to check available mailbox controls and review selected correspondence.</p>
      <Link className="ra-action-link" href="/relationships">Choose a person →</Link></section>
    <section><h2>Granola</h2><p>Review availability and the permission needed for one selected conversation.</p>
      <Link className="ra-action-link" prefetch={false} href="/home/granola">Check Granola availability</Link></section>
    <section><h2>Privacy and recovery</h2><p>Your authored notes keep their wording. Imported conversations keep selected observations and sources. Disconnecting the fictional calendar removes its plans. Saved correspondence and meeting observations have separate removal controls. Earlier recovery snapshots can contain previously saved material.</p></section>
  </div>;
}

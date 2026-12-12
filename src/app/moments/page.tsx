import LocalEvaluation from "./LocalEvaluation";
import { evaluationEnabled } from "@/lib/local-evaluation-session";
import SavedMomentFocus from "./SavedMomentFocus";
import { AskHere } from "../ConversationEntry";
import { relationshipToday } from "@/lib/relationship-cadence";
import PlanForm from "./PlanForm";
import { calendarWhen, freshCalendarCoverage } from "@/lib/selected-calendar";
import { withdrawSelectedCalendar } from "../home/calendar-actions";
import { reconsiderPlan, cancelPlan } from "../home/plan-actions";
import { connectedPreview } from "@/lib/connected-plan";
import { homeInteractionDate } from "@/lib/home-date";
import { captureLocalDay } from "@/lib/capture-calendar";
import {roleIntention} from "@/lib/meeting-observations";
import Link from "next/link";
import { changeMomentConsideration, reviseOwnerContext, retractUserRoleUpdate } from "./actions";
import MomentPeopleReview from "./MomentPeopleReview";
import {reportedActivity} from "@/lib/reported-activity";
import { momentWordingVersion, renderPersonalWorkspace } from "@/lib/relationship-store";

export const dynamic = "force-dynamic";

export default async function MomentsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; updated?: string }>;
}) {
  const [{moments, people, events, calendarGrant, journeys}, params] = await Promise.all([renderPersonalWorkspace(), searchParams]);
  const activity = reportedActivity(journeys, relationshipToday());
  const pilot = evaluationEnabled();
  const standing = (tag?:string) => calendarGrant && tag==="calendar-grant:"+calendarGrant.id ? calendarGrant : null;
  const observations = people.flatMap(person=>person.sources.flatMap(source=>(source.ownerObservations ?? []).map(item=>({person,source,item}))))
    .sort((a,b)=>b.source.observedAt.localeCompare(a.source.observedAt));
  const groups = Map.groupBy(observations,row=>row.item.kind);

  const today=relationshipToday();
  const days=Array.from({length:28},(_,i)=>new Date(Date.parse(today)-(27-i)*86400000).toISOString().slice(0,10));
  const declarations=moments.filter(m=>m.declaration);
  const plans=moments.filter(m=>!m.declaration);
  const renderMoment=(moment:(typeof moments)[number])=>moment.selectedEvent ? <li key={moment.id} id={"moment-"+moment.id} className="ra-tile p-5">
              <strong>{moment.description}</strong><p>Selected calendar plan · {calendarWhen(moment.selectedEvent)}</p>
              <p>{moment.selectedEvent.account} · {moment.selectedEvent.calendar} · checked {homeInteractionDate(captureLocalDay(standing(moment.submissionDigest)?.refreshedAt ?? moment.createdAt))}</p>
              <p>{moment.selectedEvent.needsRefresh || (standing(moment.submissionDigest) && !freshCalendarCoverage(calendarGrant!)) ? "Changed or unverified. Review again before preparation." : "Scheduled. Attendance is unconfirmed."}</p>
              {connectedPreview() && <form action={withdrawSelectedCalendar.bind(null,moment.id)}><button className="underline">Remove calendar plan</button></form>}
            </li> : (
              <li id={"moment-"+moment.id} tabIndex={-1} key={moment.id} className={"ra-tile min-w-0 scroll-mt-4 break-words p-5 target:outline-2 "+(moment.reflection || moment.description.length>360 ? "sm:col-span-2" : "")}>
                {(params.saved === moment.id || params.updated === moment.id) && (
                  <p className="mb-3 text-sm font-medium text-green-800">
                    {params.saved===moment.id && <SavedMomentFocus id={moment.id}/>}
                    {params.saved === moment.id ? "Saved this moment." : "Updated how this moment can be considered."}
                  </p>
                )}
                <p className="text-xs font-medium text-stone-500">
                  Saved {homeInteractionDate(captureLocalDay(moment.createdAt))}
                  {" · "}
                  {moment.declaration && (moment.declaration === "objective" ? "Declared objective · " : "Declared preference · ")}
                  {moment.homePlan ? "Your upcoming plan" : moment.consideration === "private" ? "Private moment" : "Eligible for optional private matching"}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm font-medium text-stone-900">{moment.description}</p>
                {moment.correctedAt && <p className="text-xs">Wording revised {homeInteractionDate(captureLocalDay(moment.correctedAt))}</p>}
                {(!moment.submissionDigest?.startsWith("home-plan:") || moment.homePlan) && (!moment.homePlan || connectedPreview()) &&
                  <AskHere statement={{mode:"revise",id:moment.id,description:moment.description,version:momentWordingVersion(moment),planDay:moment.homePlan?.day}}>
                    {moment.homePlan ? "Revise this plan" : "Edit wording"}
                  </AskHere>}
                {pilot && moment.description.length <= 140 && <LocalEvaluation momentId={moment.id} today={relationshipToday()}/>}
                {connectedPreview() && moment.homePlan && <form action={cancelPlan.bind(null,moment.id,moment.homePlan.day)}>
                  <p>Planned for {homeInteractionDate(moment.homePlan.day)} · authorized for Home</p>
                  <button className="ra-inline-link underline">Cancel plan and withdraw suggestion</button></form>}
                {connectedPreview() && moment.homePlan?.feedback && <form action={reconsiderPlan.bind(null,moment.id,moment.homePlan.feedback.basis,moment.homePlan.feedback.decision)}>
                  <p>{{"not-relevant":"Marked not relevant",incorrect:"Marked incorrect",later:"Snoozed for three days",acted:"Marked as acted on"}[moment.homePlan.feedback.decision]}</p>
                  <button className="underline">Reconsider on Home</button></form>}
                {moment.submissionDigest?.startsWith("home-plan:") && !moment.homePlan && <p>Plan withdrawn from Home</p>}
                {moment.reflection && (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">
                    <strong>What it meant to you:</strong> {moment.reflection}
                  </p>
                )}
                {moment.url && (
                  <a href={moment.url} target="_blank" rel="noopener noreferrer"
                    className="mt-2 inline-block max-w-full break-all text-sm text-stone-700 hover:underline">
                    Open saved reference ↗
                  </a>
                )}
                {!moment.homePlan && !moment.submissionDigest?.startsWith("home-plan:") && <form action={changeMomentConsideration.bind(null, moment.id)} className="mt-3">
                  <input type="hidden" name="consideration"
                    value={moment.consideration === "private" ? "consider-people" : "private"} />
                  <button type="submit" className="text-xs font-medium text-stone-700 hover:underline">
                    {moment.consideration === "private"
                      ? "Allow private connection review for this moment"
                      : "Keep private (disable future connection reviews)"}
                  </button>
                </form>}
                {moment.consideration === "consider-people" && (
                  <MomentPeopleReview momentId={moment.id} />
                )}
              </li>
            );
  return (
    <div className="space-y-7">
      <header>
        <h1 className="ra-display">You</h1>
        <p className="mt-2 mb-3 text-sm">Keep a private note, an experience or something you want to remember.</p>
        <div className="flex flex-wrap gap-2">
          <AskHere>Add a moment</AskHere>

        </div>
      </header>

      <section className="ra-reported-activity" aria-label="Your reported activity">
        <h2>Your last four weeks</h2>
        <div className="ra-activity-days" aria-label="28 days of reported activity">{days.map(day=>{
          const count=activity.filter(row=>row.day===day).length;
          return <span key={day} title={day+" · "+count+" recorded"} data-active={count>0}><span className="sr-only">{day}: {count}</span></span>;
        })}</div><div className="ra-grid-ends"><span>{homeInteractionDate(days[0])}</span><span>{homeInteractionDate(today)}</span></div>
        {!activity.length ? <p>No preparation, outreach or conversations recorded for this period.</p> : <>
          <dl>{([["prepared","Preparations"],["sent","Messages sent"],["interaction_occurred","Interactions"]] as const).map(([kind,label]) =>
            <div key={kind}><dt>{label}</dt><dd>{activity.filter(row=>row.kind===kind).length}</dd></div>)}</dl>
          <details><summary>View reported activity</summary><ul>{activity.map(row=>
            <li key={row.id}><Link href={"/relationships/"+encodeURIComponent(row.personId)+"#journey-"+encodeURIComponent(row.journeyId)}>
              {homeInteractionDate(row.day)} · {row.subject} · {{prepared:"prepared",sent:"sent",interaction_occurred:"interaction"}[row.kind as "prepared"|"sent"|"interaction_occurred"]}</Link></li>)}</ul></details>
        </>}
        <p>Based on actions you recorded and the dates you gave them.</p>
      </section>

      <div className="ra-you-columns"><section><h2 className="ra-section-title">About me</h2>
        <div className="ra-task-actions"><AskHere statement={{mode:"declare",kind:"objective"}}>Set an objective</AskHere>
          <AskHere statement={{mode:"declare",kind:"preference"}}>Declare a preference</AskHere></div>
        {declarations.length ? <ul>{declarations.map(renderMoment)}</ul> : <p className="ra-caption">No objectives or preferences declared yet.</p>}
      {events.length > 0 && <section aria-label="Role updates">
        <h2 className="ra-section-title">Role updates</h2>
        {events.map(event => <article id={"role-update-"+event.id} key={event.id} className="ra-tile p-4 mt-2">
          <p>Accepted a new role · {homeInteractionDate(event.day)}</p>
          <p className="text-sm">Reported by you. Earlier intentions can appear on Home.</p>
          <form action={retractUserRoleUpdate.bind(null,event.id)}>
            <button className="ra-inline-link">Retract this role update</button>
          </form>
        </article>)}
      </section>}

      {groups.size > 0 && <section aria-label="Your world">
        <h2 className="ra-section-title">From selected conversations</h2>
        <p className="text-sm">Observations from selected conversations. Open a statement to review its source or correct it.</p>
        <div className="grid gap-2 mt-3">{Array.from(groups,([kind,rows])=><section key={kind} className="ra-world-group ra-tile p-4">
          <h3 className="font-semibold">{{Interest:"Interests",Plan:"Plans",Project:"Projects",Analogy:"Comparisons",Experience:"Experiences",Idea:"Ideas",Ambition:"Ambitions"}[kind]}</h3>
          {Array.from(Map.groupBy(rows,row=>row.item.value),([value,bases])=><details key={value} className="mt-2">
            <summary>{value === roleIntention ? "People you wanted to update about a new role" : value}</summary>
            {bases.map(({person,source,item})=><div key={person.id+source.id} className="mt-2 text-sm">
              <Link className="ra-inline-link underline" href={"/relationships/"+encodeURIComponent(person.id)+"?evidence="+encodeURIComponent(source.id)+"#saved-evidence"}>
                {person.personLabel} · {homeInteractionDate(source.observedAt)}</Link> {item.correctedAt && <span>Corrected {item.correctedAt.slice(0,10)}</span>}
              <form action={reviseOwnerContext.bind(null,person.id,source.id,item)} className="mt-2 flex flex-wrap gap-2">
                <label>Corrected statement <input className="border rounded p-1" maxLength={140} name="statement" placeholder="I enjoy…" /></label>
                <button className="underline" name="decision" value="correct">Correct</button>
                <button className="underline" name="decision" value="remove">Remove observation</button>
              </form>
            </div>)}
          </details>)}
        </section>)}</div>
      </section>}

      </section><section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-stone-900">Plans &amp; moments</h2>
            <p className="mt-1 text-sm text-stone-600">
              {plans.length} saved. You can keep a moment without connecting it to anyone.
            </p>
          </div>
        </div>
        {connectedPreview() && <PlanForm/>}
        {plans.length === 0 && (
          <p className="mt-3 rounded-xl bg-stone-50 p-5 text-sm text-stone-600">
            Nothing saved yet. Start with any small real-world moment; no person or contact detail is required.
          </p>
        )}
        {plans.length > 0 && (
          <ol className="mt-4 grid items-start gap-2">
            {plans.map(renderMoment)}
          </ol>
        )}
      </section></div>
    </div>
  );
}

import Link from "next/link";
import { changeMomentConsideration, reviseOwnerContext, retractUserRoleUpdate } from "./actions";
import MomentPeopleReview from "./MomentPeopleReview";
import { listPersonalMoments, listRelationships, listRoleUpdates } from "@/lib/relationship-store";

export const dynamic = "force-dynamic";

export default async function MomentsPage({
  searchParams,
}: {
  searchParams: Promise<{ saved?: string; updated?: string }>;
}) {
  const [moments, people, params, events] = await Promise.all([listPersonalMoments(), listRelationships(), searchParams, listRoleUpdates()]);
  const observations = people.flatMap(person=>person.sources.flatMap(source=>(source.ownerObservations ?? []).map(item=>({person,source,item}))))
    .sort((a,b)=>b.source.observedAt.localeCompare(a.source.observedAt));
  const groups = Map.groupBy(observations,row=>row.item.kind);

  return (
    <div className="space-y-7">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Moments</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-stone-900">Your saved context</h1>
        <p className="mt-2 max-w-3xl text-sm text-stone-600">
          Save an interesting experience, idea, conversation, article or something you noticed.
          An item is not automatically a recommendation. What mattered to you may be very different
          from the thing itself.
        </p>
        <Link href="/relationships" className="mt-2 inline-block text-sm font-medium text-indigo-700 hover:underline">
          Explore your people →
        </Link>
      </header>

      {events.length > 0 && <section aria-label="Role updates">
        <h2 className="ra-section-title">Role updates</h2>
        {events.map(event => <article id={"role-update-"+event.id} key={event.id} className="ra-tile p-4 mt-2">
          <p>Accepted a new role · {event.day}</p>
          <p className="text-sm">Reported by you. Earlier intentions can appear on Home.</p>
          <form action={retractUserRoleUpdate.bind(null,event.id)}>
            <button className="ra-inline-link">Retract this role update</button>
          </form>
        </article>)}
      </section>}

      {groups.size > 0 && <section aria-label="Your world">
        <h2 className="ra-section-title">Your world</h2>
        <div className="grid gap-3 mt-3 sm:grid-cols-2">{Array.from(groups,([kind,rows])=><section key={kind} className="ra-tile p-4">
          <h3 className="font-semibold">{kind}</h3>
          {Array.from(Map.groupBy(rows,row=>row.item.value),([value,bases])=><details key={value} className="mt-2">
            <summary>{value}</summary>
            {bases.map(({person,source,item})=><div key={person.id+source.id} className="mt-2 text-sm">
              <Link className="ra-inline-link underline" href={"/relationships/"+encodeURIComponent(person.id)+"?evidence="+encodeURIComponent(source.id)+"#saved-evidence"}>
                {person.personLabel} · {source.observedAt}</Link> {item.correctedAt && <span>Corrected {item.correctedAt.slice(0,10)}</span>}
              <form action={reviseOwnerContext.bind(null,person.id,source.id,item)} className="mt-2 flex flex-wrap gap-2">
                <label>Corrected statement <input className="border rounded p-1" maxLength={140} name="statement" placeholder="I enjoy…" /></label>
                <button className="underline" name="decision" value="correct">Correct</button>
                <button className="underline" name="decision" value="remove">Remove observation</button>
              </form>
            </div>)}
          </details>)}
        </section>)}</div>
      </section>}

      <section>
        <div className="flex items-end justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-stone-900">Your saved moments</h2>
            <p className="mt-1 text-sm text-stone-600">
              {moments.length} saved. You can keep a moment without connecting it to anyone.
            </p>
          </div>
        </div>
        {moments.length === 0 && (
          <p className="mt-3 rounded-xl bg-stone-50 p-5 text-sm text-stone-600">
            Nothing saved yet. Start with any small real-world moment; no person or contact detail is required.
          </p>
        )}
        {moments.length > 0 && (
          <ol className="mt-4 space-y-4">
            {moments.map((moment) => (
              <li key={moment.id} className="rounded-2xl border border-stone-200 bg-white p-5">
                {(params.saved === moment.id || params.updated === moment.id) && (
                  <p className="mb-3 text-sm font-medium text-green-800">
                    {params.saved === moment.id ? "Saved this moment." : "Updated how this moment can be considered."}
                  </p>
                )}
                <p className="text-xs font-medium text-stone-500">
                  Saved {moment.createdAt.slice(0, 10)}
                  {" · "}
                  {moment.consideration === "private" ? "Private moment" : "Eligible for optional private matching"}
                </p>
                <p className="mt-2 whitespace-pre-wrap text-sm font-medium text-stone-900">{moment.description}</p>
                {moment.reflection && (
                  <p className="mt-2 whitespace-pre-wrap text-sm text-stone-700">
                    <strong>What it meant to you:</strong> {moment.reflection}
                  </p>
                )}
                {moment.url && (
                  <a href={moment.url} target="_blank" rel="noopener noreferrer"
                    className="mt-2 inline-block max-w-full break-all text-sm text-indigo-700 hover:underline">
                    Open saved reference ↗
                  </a>
                )}
                <form action={changeMomentConsideration.bind(null, moment.id)} className="mt-3">
                  <input type="hidden" name="consideration"
                    value={moment.consideration === "private" ? "consider-people" : "private"} />
                  <button type="submit" className="text-xs font-medium text-indigo-700 hover:underline">
                    {moment.consideration === "private"
                      ? "Allow private connection review for this moment"
                      : "Keep private (disable future connection reviews)"}
                  </button>
                </form>
                {moment.consideration === "consider-people" && (
                  <MomentPeopleReview momentId={moment.id} />
                )}
              </li>
            ))}
          </ol>
        )}
      </section>
    </div>
  );
}

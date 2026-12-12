import {encounterLabel} from "@/lib/authored-note";
import {assignNote} from "@/app/home/authored-actions";
import Link from "next/link";
import { notFound } from "next/navigation";
import { linkCapturedPerson, retryQuickCapture } from "@/app/relationships/capture-actions";
import { getCapture, listRelationships } from "@/lib/relationship-store";
import { captureLocalDay } from "@/lib/capture-calendar";

export const dynamic = "force-dynamic";

export default async function SavedCapturePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams:Promise<{review?:string}> }) {
  const { id } = await params;
  const changed = (await searchParams).review === "changed";
  const capture = await getCapture(id);
  if (!capture) notFound();
  const relationships = await listRelationships();
  const namesById = new Map(relationships.map((item) => [item.id, item.personLabel]));
  const retryAction = retryQuickCapture.bind(null, id);
  const resolveAction = linkCapturedPerson.bind(null, id);

  return (
    <div className="ra-task-page ra-saved space-y-4">
      <Link href="/relationships" className="text-sm font-medium text-indigo-700 hover:underline">
        ← People
      </Link>
      <header>
        <span className="ra-success-mark" aria-hidden="true">✓</span>
        <h1 className="ra-display">Remembered.</h1>
        <p className="ra-caption">{capture.contextRelationshipId ? "Saved with "+namesById.get(capture.contextRelationshipId) : "Saved in your memories"} · {captureLocalDay(capture.capturedAt)}</p>
        {capture.summary && <p>{capture.summary}</p>}
        {capture.note && <blockquote className="ra-quote">{capture.note}</blockquote>}
        {capture.source === "user-image" && (
          <div className="mt-5 space-y-3">
            {capture.sourceText && (
              <div className="rounded-xl bg-stone-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Text read from photo</p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-stone-800">{capture.sourceText}</p>
              </div>
            )}
            {capture.visualDetails && (
              <div className="rounded-xl bg-stone-50 p-4">
                <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">Visible details</p>
                <p className="mt-2 whitespace-pre-wrap text-sm text-stone-800">{capture.visualDetails}</p>
              </div>
            )}
          </div>
        )}
        {capture.source==="user-image" && <p className="ra-caption">The original image was not retained. Check the extracted details before relying on them.</p>}
      </header>
      <div className="ra-task-actions"><Link className="ra-small-primary" href="/">Done</Link>
        {capture.contextRelationshipId && <Link href={"/relationships/"+encodeURIComponent(capture.contextRelationshipId)}>View person</Link>}</div>
      {capture.contextRelationshipId && <Link className="ra-action-link" href={"/relationships/"+encodeURIComponent(capture.contextRelationshipId)+"?review=enrichment#enrichment"}>Find out more about {namesById.get(capture.contextRelationshipId) || "this person"}</Link>}
      {changed && <p role="alert">Check the current person selection. To create someone with a similar name, use a distinguishing label. Your original note is saved.</p>}
      {capture.status === "pending" && capture.source === "user-text" && !capture.contextRelationshipId &&
        <section className="ra-pane"><h2 className="ra-section-title">Who is this about?</h2>
          {encounterLabel(capture.note) && <form action={assignNote.bind(null,id)} className="mt-2">
            <input type="hidden" name="name" value={encounterLabel(capture.note)}/><button name="target" value="__new__" className="ra-action-link">Use the name {encounterLabel(capture.note)}</button></form>}
          <details><summary>Choose or name a person</summary><form action={assignNote.bind(null,id)} className="ra-note-assignment grid gap-3 mt-3">
            <label htmlFor="capture-person">Person</label>
            <select id="capture-person" required name="target" defaultValue="" className="border rounded p-2">
              <option value="">Choose a person</option><option value="__new__">Someone new</option>
              {relationships.map(p=><option value={p.id} key={p.id}>{p.personLabel}</option>)}
            </select>
            <label>Name for a new person <input name="name" maxLength={120} defaultValue={encounterLabel(capture.note)} className="border rounded p-2"/></label>
            <button className="ra-primary-button justify-self-start px-3">Link this note</button>
          </form></details><Link className="ra-inline-link" href="/">Decide later</Link></section>}
      {capture.status === "pending" ? (
        <details className="ra-source-note"><summary>Interpretation and source</summary>
          <p>{capture.source==="user-image" ? "Image extraction is saved. Relationship interpretation is pending." : "Your original wording is saved. No relationship interpretation has been applied."}</p>
          {process.env.OPENAI_API_KEY ? <form action={retryAction}><button className="ra-inline-link">Retry interpretation</button></form> : <p>Interpretation is unavailable offline.</p>}
        </details>
      ) : (
        <>
          <section className="rounded-2xl border border-stone-200 bg-white p-6">
            <h2 className="text-lg font-semibold">People in this memory</h2>
            {capture.people.length === 0 && (
              <p className="mt-2 text-sm text-stone-600">
                No person could be identified confidently. The note remains searchable here for later clarification.
              </p>
            )}
            <ul className="mt-3 space-y-3">
              {capture.people.map((person, index) => (
                <li key={index} className="rounded-xl border border-stone-200 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-semibold text-stone-900">{person.name}</h3>
                    <span className="text-xs text-stone-500">
                      {person.resolution === "created" ? "New provisional record" :
                        person.resolution === "linked" ? "Linked to known person" : "Identity needs a choice"}
                    </span>
                  </div>
                  {person.relationshipId ? (
                    <Link href={"/relationships/" + person.relationshipId} className="mt-2 inline-block text-sm font-medium text-indigo-700 hover:underline">
                      Open {namesById.get(person.relationshipId) || person.name}&apos;s record →
                    </Link>
                  ) : (
                    <div className="mt-3">
                      <p className="text-sm text-stone-600">
                        A person with a similar name may already exist. Nothing has been merged or duplicated.
                      </p>
                      <form action={resolveAction} className="mt-3 flex flex-wrap items-end gap-2">
                        <input type="hidden" name="personIndex" value={index} />
                        <label className="text-sm text-stone-700">
                          Who is this?
                          <select name="relationshipId" required defaultValue="" className="mt-1 block rounded-lg border border-stone-300 bg-white px-3 py-2">
                            <option value="" disabled>Choose a person</option>
                            {person.candidateIds.map((candidateId) => (
                              <option key={candidateId} value={candidateId}>{namesById.get(candidateId) ?? "Saved person"}</option>
                            ))}
                            <option value="new">Someone new (create separate record)</option>
                          </select>
                        </label>
                        <button type="submit" className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white">Resolve</button>
                      </form>
                    </div>
                  )}
                  {[person.company, person.jobTitle, person.city].some(Boolean) && (
                    <p className="mt-3 text-sm text-stone-600">
                      {[person.jobTitle, person.company, person.city].filter(Boolean).join(" · ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            {capture.contextRelationshipId && !capture.people.some((item) => item.relationshipId === capture.contextRelationshipId) && (
              <p className="mt-4 text-sm text-stone-600">
                Also filed under <Link href={"/relationships/" + capture.contextRelationshipId} className="font-medium text-indigo-700 hover:underline">
                  {namesById.get(capture.contextRelationshipId) || "the originating relationship"}
                </Link> because that is where you saved it.
              </p>
            )}
          </section>

          {(capture.sharedDetails.length > 0 || (capture.connections ?? []).length > 0 ||
            capture.otherPeople.length > 0 || capture.commitments.length > 0) && (
            <section className="rounded-2xl border border-stone-200 bg-white p-6">
              <h2 className="text-lg font-semibold">Other things remembered</h2>
              {capture.sharedDetails.length > 0 && (
                <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-stone-700">
                  {capture.sharedDetails.map((detail, index) => <li key={index}>{detail}</li>)}
                </ul>
              )}
              {(capture.connections ?? []).length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-medium text-stone-700">Connections suggested by this memory</p>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-stone-700">
                    {(capture.connections ?? []).map((link) => (
                      <li key={link.id}>
                        {link.firstName} and {link.secondName}: {link.description}
                        {link.dismissed ? " (dismissed)" : link.firstRelationshipId && link.secondRelationshipId
                          ? " (inferred, not confirmed)" : " (context only, not linked to two saved people)"}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {capture.otherPeople.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-medium text-stone-700">People mentioned (not created as contacts)</p>
                  <ul className="mt-1 list-disc pl-5 text-sm text-stone-700">
                    {capture.otherPeople.map((other, index) => <li key={index}>{other.name}: {other.connection}</li>)}
                  </ul>
                </div>
              )}
              {capture.commitments.length > 0 && (
                <div className="mt-4">
                  <p className="text-sm font-medium text-stone-700">Explicit commitments mentioned</p>
                  <ul className="mt-1 list-disc pl-5 text-sm text-stone-700">
                    {capture.commitments.map((commitment, index) => <li key={index}>{commitment.owner}: {commitment.description}</li>)}
                  </ul>
                  <p className="mt-1 text-xs text-stone-500">These are remembered facts, not automatically created reminders.</p>
                </div>
              )}
            </section>
          )}
        </>
      )}
    </div>
  );
}

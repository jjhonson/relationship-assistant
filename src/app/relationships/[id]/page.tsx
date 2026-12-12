import { evaluationFactsAtSource } from "@/lib/local-evaluation";
import { evaluationEnabled } from "@/lib/local-evaluation-session";
import ClaimEvidence,{PreparationText} from "../../ClaimEvidence";
import { prepareConversation } from "@/lib/dialogue-recall";
import GranolaEvidence from "@/app/home/granola/GranolaEvidence";
import { relationshipVoice } from "@/lib/relationship-wording";
import PersonAvatar from "@/app/PersonAvatar";
import { relationshipEditBasis } from "@/lib/relationship-record";
import Link from "next/link";
import { notFound } from "next/navigation";
import { updateRelationshipIntention, updateRelationshipLabels } from "../actions";
import { correctRelationshipName, dismissInferredConnection } from "../capture-actions";
import { connectedPreview } from "@/lib/connected-plan";
import { matchesAttendee } from "@/lib/granola/meeting";
import { renderPersonDetail, privatePreparationContext } from "@/lib/relationship-store";
import type { RelationshipContextValue, RelationshipRoleValue } from "@/lib/inference-benchmark";
import { relationshipIntentionModes } from "@/lib/relationship-record";
import ConnectionSubjectsReview from "./ConnectionSubjectsReview";
import { userOwnsCommitment } from "@/lib/connection-subjects";
import MemoryCorrectionForm from "./MemoryCorrectionForm";
import ConnectionJournal from "./ConnectionJournal";
import { relationshipContactFields, relationshipContextLabel, lastContactDescription, relationshipPortrait, relationshipInteractionHistory } from "@/lib/relationship-overview";
import { householdMembers } from "@/lib/household-clarification";
import { conversationTakeaways } from "@/lib/conversation-takeaways";
import ContactCard from "./ContactCard";
import { localCityLookup } from "@/lib/geonames-local";
import { contactAssertionsOfSource } from "@/lib/contact-assertions";
import { AskHere } from "@/app/ConversationEntry";
import SourceReference from "./SourceReference";
import PersonalPortrait from "./PersonalPortrait";
import { promiseOwnerLabel } from "@/lib/commitment-evidence";
import { homeInteractionDate } from "@/lib/home-date";
import { isConditionalIntention, isRoutineCourtesy } from "@/lib/contact-normalization";
import { inspectSavedEvidence, savedEvidenceHref } from "@/lib/attention-evidence";
import { relationshipCadence } from "@/lib/relationship-cadence";
import { relationshipConnectionStats } from "@/lib/relationship-connection-stats";
import ConnectionStats from "./ConnectionStats";
import { captureAppliedToPerson } from "@/lib/capture-return";
import { captureLocalDay, localCaptureEvidence } from "@/lib/capture-calendar";
import { getDatasetMode } from "../../../../scripts/dataset-profile.mjs";

export const dynamic = "force-dynamic";

const contextOptions: RelationshipContextValue[] = [
  "Personal relationship",
  "Family",
  "Current coworker",
  "Former colleague",
  "Recruiter",
  "Service provider",
  "Professional contact",
];

const roleOptions: RelationshipRoleValue[] = [
  "Friend",
  "Mentor",
  "Mentee",
  "Advisor",
  "Sponsor",
  "Peer",
  "Collaborator",
];

export default async function RelationshipDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ editConflict?: string; meetingSaved?: string; labels?: string; intention?: string; name?: string; memorySaved?: string; contactUpdated?: string; review?: string; evidence?: string; claim?: string; prepare?: string; meeting?:string }>;
}) {
  const { id } = await params;
  const { editConflict, meetingSaved, labels, intention, name, memorySaved, contactUpdated, review, evidence, claim, prepare, meeting } = await searchParams;
  const data = await renderPersonDetail(id);
  if (!data) notFound();
  const {person:storedRelationship,capturedNotes,journeys,connectedPeople,sharedHouseholdContext} = data;
  const relationship = localCaptureEvidence(storedRelationship, capturedNotes);
  const wording = relationshipVoice(relationship);
  const selectedEvidence = typeof evidence === "string" ? inspectSavedEvidence(relationship,evidence,typeof claim==="string" ? claim : undefined) : null;
  const granolaSource=relationship.sources.find(s=>s.id===evidence && s.granola);
  const evidenceCapture = selectedEvidence?.captureId ? capturedNotes.find(capture=>capture.id===selectedEvidence.captureId) : undefined;
  // Never render a success receipt or link from an arbitrary query parameter.
  const savedMemory = capturedNotes.find((capture) => capture.id === memorySaved && captureAppliedToPerson(capture, id));
  const labelsAction = updateRelationshipLabels.bind(null, relationship.id, relationshipEditBasis(storedRelationship, "labels"));
  const intentionAction = updateRelationshipIntention.bind(null, relationship.id, relationshipEditBasis(storedRelationship, "intention"));
  const primaryFacts = relationship.durableFacts.slice(0, 4);
  const additionalFacts = relationship.durableFacts.slice(4);
  const primaryThreads = relationship.activeThreads.slice(0, 3);
  const additionalThreads = relationship.activeThreads.slice(3);
  const inferredContexts = relationship.inferredRelationshipContexts ?? [];
  const inferredRoles = relationship.inferredRelationshipRoles ?? [];
  const labelAuthority = relationship.labelAuthority ?? "legacy-unverified";
  const nameAction = correctRelationshipName.bind(null, relationship.id, relationshipEditBasis(storedRelationship, "name"));
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: process.env.RELATIONSHIP_USER_TIME_ZONE ?? "America/Denver",
    year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const contactFields = relationshipContactFields(relationship, today, localCityLookup);
  const primaryContact = contactFields.filter(field=>(field.label === "Email" || field.label === "Phone") && field.primary);
  const context=await privatePreparationContext(id,typeof meeting==="string"?meeting:meeting===undefined?undefined:"");
  const selectedMeeting=meeting!==undefined ? context.find(p=>p.evidence[0]?.sources[0]?.source==="calendar") : undefined;
  const preparation=prepareConversation(relationship,capturedNotes,today,context);
  const homeField = contactFields.find(field=>field.label==="Location");
  const homeLocation = homeField?.primary;
  const geography=homeLocation?.geography;
  const confirmedSource=relationship.sources.find(source=>source.id==="contact-assertion:"+contactUpdated);
  const confirmedDetails=confirmedSource?contactAssertionsOfSource(confirmedSource):[];
  const contextLabel = relationshipContextLabel(relationship, today);
  const lastContact = lastContactDescription(relationship, today);
  const cadence = relationshipCadence(relationship, today);
  const unconfirmedMember = householdMembers(relationship,today).find(member => !member.confirmed);
  const portrait = relationshipPortrait(relationship, today);
  const history = relationshipInteractionHistory(relationship, capturedNotes, journeys, today);
  const lastConversation = history.find(entry=>entry.countsAsContact);
  const shared = portrait.find(group=>group.label==="Shared history")?.items.find(item=>item.sourceId);
  const lastPromise = lastConversation?.sourceId && relationship.openLoops.find(loop =>
    loop.sourceIds.includes(lastConversation.sourceId!) && loop.status === "Open" && userOwnsCommitment(loop.owner, process.env.RELATIONSHIP_USER_LABEL ?? "Jason") &&
    (loop.userConfirmed || (!isConditionalIntention(loop.commitment) && !isRoutineCourtesy(loop.commitment))));
  const recollection = lastPromise ? "Your open promise: " + lastPromise.commitment :
    lastConversation?.captureId ? capturedNotes.find(c => c.id === lastConversation.captureId)?.summary :
    lastConversation?.id.startsWith("event:") ? lastConversation.detail : undefined;
  const openPromises = relationship.openLoops.filter(loop=>loop.userConfirmed || (!isConditionalIntention(loop.commitment) && !isRoutineCourtesy(loop.commitment)));
  const recordedTitles = contactFields.find(field=>field.label==="Title");
  const professional = contactFields.filter(field=>field.label==="Title" || field.label==="Company")
    .filter(field=>field.primary).sort((a,b)=>Number(b.label==="Title")-Number(a.label==="Title"));
  const savedConversation=relationship.sources.find(source=>source.id===meetingSaved&&source.id.startsWith("pasted:")&&source.source==="manual");
  const remembered = savedConversation ? conversationTakeaways(relationship,savedConversation) : [];
  const stats = relationshipConnectionStats(relationship, history, today);
  const savedTopics = [shared, ...portrait.filter((group) => group.label !== "Earlier chapters").flatMap((group) => group.items.slice(0, 1))].filter((item,index,all) => item && all.indexOf(item) === index).slice(0,3).map(item => ({label:wording(item!.label),value:wording(item!.value,item===shared)+(item!.contextSourceIds ? " (source unverified)" : "")}));

  if (prepare==="1") return <article className="ra-task-page" id="preparation">
    <Link className="ra-back" href={meeting!==undefined?"/":"/relationships/"+encodeURIComponent(id)}>‹ {meeting!==undefined?"Home":relationship.personLabel}</Link>
    <header className="ra-detail-heading"><PersonAvatar id={id} name={relationship.personLabel} large/>
      <div><p className="ra-caption">{selectedMeeting?.meetingWhen ?? "Conversation briefing"}</p>
        <h1>{selectedMeeting?.evidence[0].value ?? "Prepare with "+relationship.personLabel}</h1>
        {selectedMeeting && <p>{relationship.personLabel}<ClaimEvidence label="this scheduled meeting" items={selectedMeeting.evidence}/></p>}
      </div></header>
    {meeting!==undefined && !selectedMeeting && <p role="status">This calendar entry is no longer available.</p>}
    <PreparationText paragraphs={preparation.paragraphs.filter(p=>!selectedMeeting || p.evidence!==selectedMeeting.evidence)} personId={id}/>
    <div className="ra-task-actions"><Link href={"/relationships/"+encodeURIComponent(id)}>View person</Link>
      {lastConversation && <Link href={"/relationships/"+encodeURIComponent(id)+"?review=cadence#history-heading"}>Last conversation</Link>}</div>
  </article>;
  return (
    <div className="ra-person-page mx-auto max-w-4xl space-y-5 pb-12">
      <Link href="/relationships" className="text-sm font-medium text-stone-600 hover:underline">
        ← People
      </Link>

      {editConflict && ["name", "labels", "intention"].includes(editConflict) && (
        <p role="alert">The saved {editConflict} changed while you were editing. Review the current value and submit your edit again.</p>
      )}
      {savedMemory && (
        <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-stone-700">
          <span>Memory saved.</span>
          <Link href={"/captures/" + encodeURIComponent(savedMemory.id)} className="text-stone-600 underline underline-offset-4 hover:text-stone-900">View saved memory</Link>
        </p>
      )}
      {confirmedDetails.length>0 && (
        <p role="status" className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
          Confirmed: {confirmedDetails.map(item=>(item.field==="Location"?"Home location":item.field)+": "+item.value).join(" · ")}. Earlier observations are retained.
        </p>
      )}
      {savedConversation && (
        <div role="status" className="rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm text-stone-700">
          <p className="font-medium">Conversation saved · {homeInteractionDate(savedConversation.observedAt)}</p>
          {savedConversation.assumedMeetingYear&&<p className="mt-1 text-xs text-stone-500">The source omitted the year; the current year was used.</p>}
          {remembered.length>0&&<details className="mt-2 text-sm">
            <summary className="cursor-pointer font-medium">Takeaways from this conversation</summary>
            <p className="mt-2 text-xs text-stone-500">Dated interpretations linked to this conversation.</p>
            <ul className="mt-2 space-y-1">{remembered.map((item,index)=><li key={index}>{item.label}: {item.value}</li>)}</ul>
          </details>}
        </div>
      )}
      {labels === "1" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Relationship context updated.
        </div>
      )}
      {intention === "1" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Relationship intention saved. It stays yours to set and change, not the AI&apos;s.
        </div>
      )}
      {name === "1" && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
          Name corrected and saved as user-confirmed.
        </div>
      )}

      <header className="ra-identity">
        <div className="flex items-center gap-4">
          <PersonAvatar id={id} name={relationship.personLabel} large />
          <div className="min-w-0">
            <h1 className="break-words text-2xl font-semibold tracking-tight text-stone-950 sm:text-3xl">{relationship.personLabel}</h1>
            {professional.length>0 && <p className="mt-1 text-stone-700">{professional.map(field => <span key={field.label} className="mr-3 inline-block">{field.label} · {field.primary!.value} <small>({homeInteractionDate(field.primary!.observedAt)})</small></span>)}</p>}
            {recordedTitles && recordedTitles.values.length>1 && !recordedTitles.userConfirmedOn &&
              <p className="text-sm text-stone-600">{recordedTitles.primary ? "Other recorded titles" : "Exact title unconfirmed"} · {
                recordedTitles.values.filter(v=>v!==recordedTitles.primary).slice(0,2).map(v=>v.value).join(" / ")}</p>}
            {homeLocation && <p className="mt-1 text-sm text-stone-600">{homeField?.newerContradiction ? "Home observations disagree" : "Home · " + homeLocation.value}</p>}
            {shared && <p className="mt-2 text-sm">{wording(shared.value,true)} {shared.sourceId && <Link className="ra-inline-link underline" href={savedEvidenceHref(id,shared.sourceId)}>Source</Link>}</p>}
            {contextLabel && <p className="mt-1 text-sm text-stone-600" title={contextLabel.inferred ? "Suggested relationship context" : "Confirmed relationship context"}>
              {contextLabel.value}{contextLabel.inferred && <span className="sr-only"> (suggested)</span>}
            </p>}
            {relationship.personLabelAuthority === "inferred-unverified" && <p className="mt-1 text-xs text-stone-500">Name not yet confirmed.</p>}
          </div>
        </div>
        {primaryContact.length > 0 && <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
          {primaryContact.map(field=><div key={field.label} className="min-w-0">
            <dt className="text-xs text-stone-600">
              {field.label} · {homeInteractionDate(field.primary!.observedAt)}
              {field.newerContradiction && " · Newer evidence differs"}
            </dt>
            <dd className="break-words text-sm">{field.primary!.value}</dd>
          </div>)}
        </dl>}
      </header>

      <div className="ra-person-overview"><div>
      {capturedNotes.some(n=>n.source==="user-text" && n.contextRelationshipId===id && n.status==="pending") && <section className="ra-pane">
        <h2>What you remembered</h2>{capturedNotes.filter(n=>n.source==="user-text" && n.contextRelationshipId===id && n.status==="pending").slice(0,3).map(n=>
          <div key={n.id}><blockquote className="ra-quote">{n.note}</blockquote><Link className="ra-inline-link" href={"/captures/"+encodeURIComponent(n.id)}>Original note · {captureLocalDay(n.capturedAt)}</Link></div>)}</section>}
      <ConnectionSubjectsReview
        key={id + ":" + relationship.updatedAt + ":" + (relationship.actionableMemoryFeedback?.length ?? 0) +
          ":" + (relationship.dismissedConnectionSubjects?.length ?? 0)}
        personLabel={relationship.personLabel} relationshipId={relationship.id} modelAvailable={Boolean(process.env.OPENAI_API_KEY)} savedTopics={savedTopics}>
        <PersonalPortrait captureIds={new Set(capturedNotes.map(note => note.id))} record={relationship} groups={portrait.map(group => ({...group, items:group.items.filter(item => item.id !== shared?.id)})).filter(group => group.items.length)} today={today} />
        {unconfirmedMember && <p className="text-sm text-stone-600">How is {unconfirmedMember.name} related to {relationship.personLabel}?
          {" "}<AskHere>Clarify household relationship</AskHere></p>}
      </ConnectionSubjectsReview></div><aside>      {lastConversation && recollection && <section className="ra-recollection">
        <h2>Where you left off</h2>
        <p>{wording(recollection)}</p>
        <details className="ra-answer-sources"><summary>Source</summary>
          <p>{lastConversation.label} · {homeInteractionDate(lastConversation.date)} {lastConversation.sourceId
            ? <Link className="underline" href={savedEvidenceHref(id,lastConversation.sourceId)}>View source</Link>
            : lastConversation.captureId && <Link className="underline" href={"/captures/"+encodeURIComponent(lastConversation.captureId)}>View memory</Link>}</p>
        </details>
      </section>}

      </aside></div>
<div className="ra-person-secondary">        <div className="ra-person-tools">
          <AskHere>Ask or update · {relationship.personLabel}</AskHere>
        </div>
        <details className="ra-contact-details" open={review==="home" || undefined}><summary>Contact details</summary>
          <ContactCard fields={contactFields} geography={geography} reviewHome={review==="home"} />
        </details>
        <details id="enrichment" open={review==="enrichment" || undefined} className="ra-contact-details">
          <summary>Find out more</summary>
          <p>Choose a source for {relationship.personLabel}. Each source has its own identity and permission review.</p>
          <div className="mt-3 grid justify-items-start gap-3">
            <AskHere>Add your recollection or a selected exchange</AskHere>
            {(getDatasetMode() === "personal" || (connectedPreview() && matchesAttendee(relationship,"rowan@example.test",today)))
              ? <Link className="ra-inline-link underline" href={"/relationships/"+encodeURIComponent(id)+"/gmail"}>Import from Gmail</Link>
              : <p>Gmail review is unavailable for this record in this workspace.</p>}
            <Link prefetch={false} className="ra-inline-link underline" href={"/home/granola?person="+encodeURIComponent(id)}>Review a selected Granola meeting</Link>
          </div>
        </details>
      <Link className="ra-inline-link" id="preparation" href={"/relationships/"+encodeURIComponent(id)+"?prepare=1#preparation"}>Prepare for a conversation</Link>
</div>

      {typeof evidence === "string" && (
        <section id="saved-evidence" className="rounded-xl border border-stone-200 bg-white p-5 space-y-3 scroll-mt-4" aria-labelledby="saved-evidence-heading">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="saved-evidence-heading" className="text-lg font-semibold">Saved evidence</h2>
            <Link href={"/relationships/" + encodeURIComponent(relationship.id)} scroll={false} className="text-sm underline">Close evidence</Link>
          </div>
          {selectedEvidence ? <>
            <p className="text-sm font-medium">{selectedEvidence.label} · {homeInteractionDate(selectedEvidence.day)}{selectedEvidence.assumedYear ? " · Year inferred" : ""}</p>
            <p className="text-sm text-stone-600">Structured memories associated with this saved source, not a verbatim reconstruction of the original material.</p>
            {relationship.sources.find(s=>s.id===evidence)?.gmailImport?.reviewedCorrections?.map(c=><div key={c.noteId} className="ra-pane">
              <p>Original proposed observation · {c.original}</p><Link className="ra-inline-link" href={"/captures/"+encodeURIComponent(c.noteId)}>Your correction · {capturedNotes.find(n=>n.id===c.noteId)?.note}</Link></div>)}
            {selectedEvidence.uncertainSpeaker && <p>Speaker attribution is uncertain.</p>}
            {selectedEvidence.uncertainDate && <p>The interaction date is uncertain.</p>}
            {claim && <p className="font-medium">{selectedEvidence.claim ?
              selectedEvidence.claim.label+" · "+selectedEvidence.claim.value : "This statement is no longer attributable to this source."}</p>}
            <details open={!claim}><summary className="cursor-pointer">Retained context from this source</summary>
            {selectedEvidence.details.length ? <ul className="space-y-2 text-sm">
              {selectedEvidence.details.map((item,index) => <li key={index}><span className="font-medium">{item.label}:</span> {item.value}</li>)}
            </ul> : <p className="text-sm text-stone-600">No further attributable structured context is recorded for this source.</p>}</details>
            {evaluationEnabled() && evaluationFactsAtSource(relationship,evidence,today).map(f => <p key={f.id}><Link prefetch={false} className="ra-inline-link underline"
                href={savedEvidenceHref(id,evidence,"fact:"+f.id)}>Observation link · {f.value}</Link></p>)}
            {granolaSource ? <GranolaEvidence person={relationship} source={granolaSource} claim={typeof claim==="string" ? claim : undefined}/> : evidenceCapture ? <Link href={"/captures/" + encodeURIComponent(evidenceCapture.id)} className="ra-inline-link underline">View saved memory</Link>
              : <p className="text-xs text-stone-600">No linked original material is available here. Pasted transcripts, raw imported mail and images are not retained.</p>}
            {selectedEvidence.canLink && <SourceReference key={selectedEvidence.id} personId={id} sourceId={selectedEvidence.id} url={selectedEvidence.referenceUrl} />}
          </> : <p className="text-sm text-stone-600">This saved source is no longer available for this relationship.</p>}
        </section>
      )}

      <details className="ra-history space-y-3" id="history-heading" open={review==="cadence" || undefined}>
        <summary>History and cadence{lastConversation ? " · " + homeInteractionDate(lastConversation.date) : ""}</summary>
        <ConnectionStats adjusting={review==="cadence"} stats={stats} lastContact={lastContact} cadence={cadence} relationshipId={relationship.id} cadenceDays={relationship.contactCadenceDays} />
        <h3 className="pt-2 text-sm font-semibold text-stone-700">History</h3>
        {history.length ? (
          <>
            <ol className="divide-y divide-stone-100 rounded-xl border border-stone-200 bg-white px-5">
              {history.slice(0, 5).map((entry) => (
                <li key={entry.id} className="py-3">
                  <p className="text-sm font-medium text-stone-900">{homeInteractionDate(entry.date)}</p>
                  <p className="mt-0.5 text-xs text-stone-500">{entry.label}</p>
                  <p className="mt-1 text-sm text-stone-700">{wording(entry.detail)}</p>
                  {entry.captureId ? <Link href={"/captures/" + encodeURIComponent(entry.captureId)} className="text-xs text-stone-600 underline underline-offset-2">View saved memory</Link> : entry.sourceId && <Link href={savedEvidenceHref(relationship.id,entry.sourceId)} className="text-xs text-stone-600 underline underline-offset-2">View supporting memory</Link>}
                </li>
              ))}
            </ol>
            {history.length > 5 && (
              <details className="text-sm text-stone-600">
                <summary className="cursor-pointer">Earlier history ({history.length - 5})</summary>
                <ol className="mt-2 space-y-3">
                  {history.slice(5).map((entry) => (
                    <li key={entry.id} className="border-b border-stone-100 pb-3">
                      <p className="font-medium">{homeInteractionDate(entry.date)} · {entry.label}</p>
                      <p className="mt-1">{wording(entry.detail)}</p>
                      {entry.captureId ? <Link href={"/captures/" + encodeURIComponent(entry.captureId)} className="underline underline-offset-2">View saved memory</Link> : entry.sourceId && <Link href={savedEvidenceHref(relationship.id,entry.sourceId)} className="underline underline-offset-2">View supporting memory</Link>}
                    </li>
                  ))}
                </ol>
              </details>
            )}
          </>
        ) : <p className="text-sm text-stone-500">No dated interaction history recorded yet.</p>}
      </details>

      <details className="rounded-2xl border border-stone-200 bg-white p-4 sm:p-5">
        <summary className="cursor-pointer text-sm font-medium text-stone-700">All memories, settings and sources</summary>
        <div className="mt-5 space-y-5">
        <section className="rounded-xl border border-stone-200 bg-white p-5">
          <h2 className="text-lg font-semibold">Relationship settings</h2>
        <details className="mt-3">
          <summary className="cursor-pointer text-sm font-medium text-indigo-700">Correct name</summary>
          <form action={nameAction} className="mt-3 flex flex-wrap items-end gap-2">
            <label className="text-sm text-stone-700">
              Name
              <input name="personLabel" required maxLength={120} defaultValue={relationship.personLabel}
                className="mt-1 block rounded-lg border border-stone-300 px-3 py-2" />
            </label>
            <button type="submit" className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white">Save correction</button>
          </form>
        </details>
        <div className="mt-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            {labelAuthority === "user-confirmed" ? "Your confirmed relationship labels" :
              labelAuthority === "legacy-unverified" ? "Previously saved labels (review needed)" : "Your confirmed relationship labels"}
          </p>
          {labelAuthority === "legacy-unverified" && (
            <p className="mt-1 text-xs text-amber-700">
              These labels predate provenance tracking. We cannot tell which were selected by you and which came from AI.
              Review and save them below to confirm your choices.
            </p>
          )}
          <div className="mt-2 flex flex-wrap gap-2 text-sm">
          {relationship.relationshipContexts.map((item) => (
            <span key={item} className="rounded-full bg-indigo-50 px-3 py-1 text-indigo-800">
              {item}
            </span>
          ))}
          {relationship.relationshipRoles.map((item) => (
            <span key={item} className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">
              {item}
            </span>
          ))}
          {relationship.relationshipContexts.length === 0 && relationship.relationshipRoles.length === 0 && (
            <span className="text-stone-500">No labels confirmed yet.</span>
          )}
          </div>
        </div>
        {(inferredContexts.length > 0 || inferredRoles.length > 0) && (
          <div className="mt-4 border-t border-stone-100 pt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">AI-suggested (not confirmed)</p>
            <p className="mt-1 text-xs text-stone-600">
              Suggestions from conversation evidence, not changes to your confirmed labels.
              Select any you agree with in the editor below to confirm them.
            </p>
            <ul className="mt-2 flex flex-wrap gap-2 text-sm">
              {[...inferredContexts.map((item) => ({ ...item, kind: "Context" })),
                ...inferredRoles.map((item) => ({ ...item, kind: "Role" }))].map((item) => (
                <li key={item.kind + ":" + item.value} className="rounded-lg border border-dashed border-stone-300 px-3 py-2 text-stone-700">
                  <span className="font-medium">{item.value}</span>
                  <span className="ml-2 text-xs text-stone-500">{item.kind} · Unverified · {item.lastSuggestedAt}</span>
                  <span className="block text-xs text-stone-500">
                    Source: {item.sourceIds.map((id) => relationship.sources.find((source) => source.id === id)?.label ?? "Recorded evidence").join(", ")}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <p className="mt-4 text-sm text-stone-600">
          Last observed interaction: {relationship.lastInteractionAt ?? "Unknown"} · {relationship.sources.length} source
          {relationship.sources.length === 1 ? "" : "s"} represented
        </p>

        <details className="mt-5 border-t border-stone-200 pt-4">
          <summary className="cursor-pointer text-sm font-medium text-indigo-700">
            Review / confirm relationship labels
          </summary>
          <form action={labelsAction} className="mt-4 space-y-4">
            <p className="text-sm text-stone-600">
              Choose only the contexts and roles you personally confirm. AI suggestions remain separate until you select them.
            </p>
            <fieldset>
              <legend className="text-xs font-semibold uppercase tracking-wide text-stone-500">Contexts</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {contextOptions.map((value) => (
                  <label key={value} className="flex items-center gap-2 rounded-full border border-stone-300 px-3 py-1.5 text-sm">
                    <input
                      type="checkbox"
                      name="context"
                      value={value}
                      defaultChecked={relationship.relationshipContexts.includes(value)}
                    />
                    {value}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset>
              <legend className="text-xs font-semibold uppercase tracking-wide text-stone-500">Roles</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {roleOptions.map((value) => (
                  <label key={value} className="flex items-center gap-2 rounded-full border border-stone-300 px-3 py-1.5 text-sm">
                    <input
                      type="checkbox"
                      name="role"
                      value={value}
                      defaultChecked={relationship.relationshipRoles.includes(value)}
                    />
                    {value}
                  </label>
                ))}
              </div>
            </fieldset>
            <button
              type="submit"
              className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
            >
              Save confirmed labels
            </button>
          </form>
        </details>

        </section>
        <ConnectionJournal relationshipId={relationship.id} journeys={journeys} />
      {(connectedPeople.length > 0 || sharedHouseholdContext.length > 0) && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Connected people and shared context</h2>
          <p className="mt-1 text-sm text-stone-600">
            Connections inferred from memories you saved, not confirmed relationships. Notes from another person
            are not treated as conversations you had with {relationship.personLabel}.
          </p>
          {connectedPeople.length > 0 && (
            <ul className="mt-4 space-y-3">
              {connectedPeople.map(({ related, link, event }) => (
                <li key={link.id} className="rounded-xl border border-stone-200 p-4">
                  <Link href={"/relationships/" + related.id} className="font-medium text-indigo-700 hover:underline">
                    {related.personLabel}
                  </Link>
                  <span className="ml-2 text-xs text-stone-500">{link.kind === "household" ? "Shared household" :
                    link.kind === "colleague" ? "Colleague" : link.kind === "family" ? "Family connection" : "Connection"} · Unverified</span>
                  <p className="mt-1 text-sm text-stone-700">{link.description}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-3 text-xs">
                    <Link href={"/captures/" + event.id} className="text-indigo-700 hover:underline">View source memory</Link>
                    <form action={dismissInferredConnection.bind(null, id, event.id, link.id)}>
                      <button type="submit" className="font-medium text-rose-700 hover:underline">Not connected</button>
                    </form>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {sharedHouseholdContext.length > 0 && (
            <div className="mt-4 border-t border-stone-100 pt-4">
              <h3 className="text-sm font-semibold text-stone-800">Potentially shared household details</h3>
              <ul className="mt-2 space-y-3">
                {sharedHouseholdContext.map(({ event, detail, via }, index) => (
                  <li key={event.id + ":" + index} className="rounded-lg bg-stone-50 p-3 text-sm text-stone-700">
                    {detail}
                    <p className="mt-1 text-xs text-stone-500">
                      From a saved memory about {via.personLabel}, not an interaction with {relationship.personLabel}.
                      {" "}<Link href={"/captures/" + event.id} className="text-indigo-700 hover:underline">Review source</Link>
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}

      <section className="rounded-2xl border border-indigo-200 bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">Your intention</p>
            <h2 className="mt-1 text-xl font-semibold text-stone-900">What does a good relationship look like?</h2>
            <p className="mt-2 max-w-3xl text-sm text-stone-600">
              Set the kind of connection you want to maintain. This is your goal, not a closeness score or a
              category the system will change based on how often you talk.
            </p>
          </div>
          {relationship.intention?.mode && (
            <span className="rounded-full bg-indigo-100 px-3 py-1.5 text-sm font-semibold text-indigo-800">
              {relationship.intention.mode}
            </span>
          )}
        </div>
        <form action={intentionAction} className="mt-5 space-y-4">
          <label className="block text-sm font-medium text-stone-700">
            Relationship mode
            <select
              name="intentionMode"
              defaultValue={relationship.intention?.mode ?? ""}
              className="mt-1 block w-full max-w-md rounded-lg border border-stone-300 bg-white px-3 py-2"
            >
              <option value="">Not set yet</option>
              {relationshipIntentionModes.map((mode) => (
                <option key={mode} value={mode}>{mode}</option>
              ))}
            </select>
          </label>
          <p className="text-xs text-stone-500">
            Stay in Touch (professional distance) · Stay Connected (warm professional tie) ·
            Stay Close (close friends or family). These are different destinations, not steps on a ladder.
          </p>
          <label className="block text-sm font-medium text-stone-700">
            What would you like this relationship to be like over time? <span className="font-normal text-stone-500">(optional)</span>
            <textarea
              name="desiredOutcome"
              rows={3}
              maxLength={600}
              defaultValue={relationship.intention?.desiredOutcome ?? ""}
              placeholder="For example: Be a trusted former colleague who shares useful ideas, remembers what matters, and stays naturally connected."
              className="mt-1 block w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
            />
          </label>
          <button
            type="submit"
            className="rounded-lg bg-indigo-700 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-800"
          >
            Save relationship intention
          </button>
        </form>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Durable context</h2>
          <p className="mt-1 text-sm text-stone-600">
            Stable things worth carrying forward, not a transcript summary.
          </p>
          {relationship.durableFacts.length === 0 ? (
            <p className="mt-4 text-sm text-stone-500">No durable facts captured yet.</p>
          ) : (
            <>
              <ul className="mt-4 space-y-3">
                {primaryFacts.map((fact) => (
                  <li key={fact.id} className="rounded-xl bg-stone-50 p-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                          {fact.category} · {fact.label}
                        </p>
                        <p className="mt-1 text-sm font-medium text-stone-900">{fact.value}</p>
                      </div>
                      <span className="text-xs text-stone-500">{fact.lastObservedAt}</span>
                    </div>
                  </li>
                ))}
              </ul>
              {additionalFacts.length > 0 && (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer font-medium text-indigo-700">
                    {additionalFacts.length} more things remembered
                  </summary>
                  <ul className="mt-3 space-y-3">
                    {additionalFacts.map((fact) => (
                      <li key={fact.id} className="rounded-xl bg-stone-50 p-3">
                        <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                          {fact.category} · {fact.label}
                        </p>
                        <p className="mt-1 text-sm text-stone-800">{fact.value}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>

        <div className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Active threads</h2>
          <p className="mt-1 text-sm text-stone-600">
            Topics mentioned previously. They may have changed since the last conversation.
          </p>
          {relationship.activeThreads.length === 0 ? (
            <p className="mt-4 text-sm text-stone-500">No active threads captured yet.</p>
          ) : (
            <>
              <ul className="mt-4 space-y-4">
                {primaryThreads.map((thread) => (
                  <li key={thread.id} className="rounded-xl border border-stone-200 p-4">
                    <h3 className="font-semibold text-stone-900">{thread.topic}</h3>
                    <p className="mt-1 text-sm text-stone-700">{thread.state}</p>
                    <p className="mt-3 text-xs font-medium text-indigo-700">
                      Earlier context: {thread.nextChangeSignal}
                    </p>
                  </li>
                ))}
              </ul>
              {additionalThreads.length > 0 && (
                <details className="mt-3 text-sm">
                  <summary className="cursor-pointer font-medium text-indigo-700">
                    {additionalThreads.length} more active threads
                  </summary>
                  <ul className="mt-3 space-y-3">
                    {additionalThreads.map((thread) => (
                      <li key={thread.id} className="rounded-xl border border-stone-200 p-3">
                        <p className="font-medium text-stone-900">{thread.topic}</p>
                        <p className="mt-1 text-sm text-stone-600">{thread.state}</p>
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>
      </section>

      {relationship.stewardshipOpportunities.length > 0 && (
        <details id="future-signals" className="rounded-xl border border-stone-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-medium text-stone-700">
            Earlier possibilities ({relationship.stewardshipOpportunities.length})
          </summary>
          <p className="mt-2 text-xs text-stone-500">
            Things mentioned in earlier conversations, not events you need to monitor or verify.
          </p>
          <ul className="mt-3 space-y-2">
            {relationship.stewardshipOpportunities.map((opportunity) => (
              <li key={opportunity.id} className="rounded-lg bg-stone-50 p-3 text-sm">
                <p className="font-medium text-stone-900">{opportunity.reason}</p>
                <p className="mt-1 text-stone-600">Context mentioned: {opportunity.trigger}</p>
                <p className="mt-1 text-xs text-stone-500">Captured {opportunity.observedAt}
                  {opportunity.userConfirmed ? " · User-confirmed correction" : ""}
                </p>
                <details className="mt-2 text-xs text-stone-600">
                  <summary className="cursor-pointer">Source information</summary>
                  <ul className="mt-1 space-y-1">
                    {opportunity.sourceIds.map((id) => {
                      const source = relationship.sources.find((item) => item.id === id);
                      return <li key={id}>{source ? source.label + " · " + source.observedAt : "Source no longer available"}</li>;
                    })}
                  </ul>
                </details>
                <MemoryCorrectionForm relationshipId={relationship.id}
                  target={{ kind: "opportunity", id: opportunity.id }}
                  text={opportunity.reason} context={opportunity.trigger} />
              </li>
            ))}
          </ul>
        </details>
      )}

      {openPromises.length > 0 && (
        <section id="recorded-commitments" className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Open commitments</h2>
          <ul className="mt-4 space-y-3">
            {openPromises.map((loop) => (
              <li key={loop.commitment + loop.owner} className="rounded-xl bg-amber-50 p-4">
                <p className="font-medium text-amber-950">{wording(loop.commitment)}</p>
                <p className="mt-1 text-sm text-amber-800">{promiseOwnerLabel(loop.owner,relationship.personLabel)} · {loop.status}
                  {loop.userConfirmed ? " · User-confirmed correction" : ""}
                </p>
                <details className="mt-2 text-xs text-stone-600">
                  <summary className="cursor-pointer">Source information</summary>
                  <ul className="mt-1 space-y-1">
                    {loop.sourceIds.map((id) => {
                      const source = relationship.sources.find((item) => item.id === id);
                      return <li key={id}>{source ? source.label + " · " + source.observedAt : "Source no longer available"}</li>;
                    })}
                  </ul>
                </details>
                <MemoryCorrectionForm relationshipId={relationship.id}
                  target={{ kind: "open-loop", commitment: loop.commitment, owner: loop.owner }}
                  text={loop.commitment} context={loop.owner}
                  canMarkDone={userOwnsCommitment(loop.owner, process.env.RELATIONSHIP_USER_LABEL ?? "Jason")} />
              </li>
            ))}
          </ul>
        </section>
      )}

      {(relationship.actionableMemoryFeedback?.length ?? 0) > 0 && (
        <details className="rounded-2xl border border-stone-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-medium text-stone-800">
            Memory changes ({relationship.actionableMemoryFeedback?.length})
          </summary>
          <p className="mt-2 text-xs text-stone-600">
            The original source remains recorded here. Retired memories no longer appear in active attention.
          </p>
          <ol className="mt-3 space-y-3">
            {relationship.actionableMemoryFeedback?.map((item, index) => (
              <li key={item.key + ":" + item.decidedAt + ":" + index} className="rounded-lg bg-stone-50 p-3 text-sm">
                <p className="font-medium text-stone-900">{item.originalText}</p>
                <p className="mt-1 text-xs text-stone-600">
                  {item.completionEvidence ? (
                    <Link href={savedEvidenceHref(relationship.id, item.completionEvidence.sourceId)} className="underline underline-offset-2">
                      Fulfillment inferred · {homeInteractionDate(item.completionEvidence.observedAt)}
                    </Link>
                  ) : <>{item.disposition} · {captureLocalDay(item.decidedAt)}</>}
                </p>
                {item.replacement && (
                  <p className="mt-1 text-sm text-stone-700">
                    User-confirmed replacement: {item.replacement.text}
                  </p>
                )}
                <p className="mt-1 text-xs text-stone-600">
                  Original source{item.sourceIds.length === 1 ? "" : "s"}:{" "}
                  {item.sourceIds.map((id, index) => {
                    const source = relationship.sources.find(candidate => candidate.id === id);
                    return <span key={id}>
                      {index > 0 && ", "}
                      {source ? <Link href={savedEvidenceHref(relationship.id, id)} className="underline underline-offset-2">
                        {source.label} · {homeInteractionDate(source.observedAt)}
                      </Link> : "Source no longer available"}
                    </span>;
                  })}
                </p>
              </li>
            ))}
          </ol>
        </details>
      )}

      {capturedNotes.length > 0 && (
        <section className="rounded-2xl border border-stone-200 bg-white p-6">
          <h2 className="text-lg font-semibold">Remembered moments</h2>
          <p className="mt-1 text-sm text-stone-600">Notes and photos you saved yourself. Select one to see its source details and everyone linked to it.</p>
          <ol className="mt-4 space-y-3">
            {capturedNotes.map((capture) => (
              <li key={capture.id} className="rounded-xl border border-stone-200 p-4">
                <Link href={"/captures/" + capture.id} className="font-medium text-indigo-700 hover:underline">
                  {captureLocalDay(capture.capturedAt)} · {capture.summary || (capture.source === "user-image" ? "Saved photo" : "Saved note")}
                </Link>
                <p className="mt-1 line-clamp-2 text-sm text-stone-600">
                  {capture.source === "user-image" ? "Photo" : "Note"}
                  {capture.note ? ` · ${capture.source === "user-image" ? "Your context: " : ""}${capture.note}` : " · No written context"}
                </p>
                {capture.status === "pending" && <span className="text-xs text-amber-700">Awaiting interpretation</span>}
              </li>
            ))}
          </ol>
        </section>
      )}

      <details className="rounded-2xl border border-stone-200 bg-white p-6">
        <summary className="cursor-pointer font-semibold">Sources and limits</summary>
        {(relationship.identities?.length ?? 0) > 0 && (
          <>
            <h3 className="mt-4 font-semibold text-stone-900">Confirmed identities</h3>
            <ul className="mt-2 space-y-2 text-sm text-stone-600">
              {relationship.identities.map((identity) => (
                <li key={identity.id}>
                  {identity.source} · {identity.kind} · {identity.value}
                </li>
              ))}
            </ul>
          </>
        )}
        <h3 className="mt-4 font-semibold text-stone-900">Sources</h3>
        <ul className="mt-2 space-y-2 text-sm text-stone-600">
          {relationship.sources.map((source) => (
            <li key={source.id}>
              {source.observedAt} · {source.label} · {source.source}
            </li>
          ))}
        </ul>
        {relationship.unknowns.length > 0 && (
          <>
            <h3 className="mt-5 font-semibold text-stone-900">Unknowns</h3>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-stone-600">
              {relationship.unknowns.map((item) => <li key={item}>{item}</li>)}
            </ul>
          </>
        )}
      </details>
        </div>
      </details>
    </div>
  );
}

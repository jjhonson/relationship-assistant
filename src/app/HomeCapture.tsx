"use client";

import {authoredNoteEligible} from "@/lib/authored-note";
import {saveStatement} from "./moments/actions";
import {statementPrompt, type StatementDraft} from "@/lib/personal-statement";
import {rememberWords} from "./home/authored-actions";
import SavedPlanReview, {type SavedPlanOffer} from "./home/SavedPlanReview";
import PersonAvatar from "@/app/PersonAvatar";
import { useEffect, useId, useImperativeHandle, type Ref, useRef, useState, useTransition, type ChangeEvent, type ClipboardEvent, type DragEvent, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { saveHomePhotoInput, submitHomeText } from "./home/actions";
import type { HomeCaptureChoices, HomeCapturePlan } from "@/lib/home-direct-capture";
import type { HomePersonChoice } from "@/lib/home-identity";
import { captureAttachmentAccept, classifyCaptureAttachment, clipboardPhoto, hasFileDrag, droppedCaptureFile } from "@/lib/capture-attachment";
import type { PersonEntryAnswer } from "@/lib/relationship-entry";
import { localContactProposal, type ContactEditReview } from "@/lib/contact-edit-review";
import { validSourceReference } from "../../scripts/store-collections.mjs";
import { editedAttachment, type AttachedRange } from "@/lib/attachment-draft";
import { householdStatement } from "@/lib/household-clarification";
import { shouldSubmitComposerKey } from "@/lib/composer-keyboard";
import { composerSubmissionAvailable } from "@/lib/composer-availability";
import { meetingHeaderDay, recentAssumedMeetingDay, parseMeetingExport } from "@/lib/meeting-export";

import AnswerSources from "./AnswerSources";
import { connectionRequest, type Starter, starterFor, personalNote, addPattern, prepPattern, integrationTerm, type DialogueContext } from "@/lib/dialogue-intents";
import { reportsRoleAcceptance } from "@/lib/meeting-observations";
import { dialogueInputLabel } from "@/lib/dialogue-input-label";
import { extractAttributedTurns } from "@/lib/meeting-observations";
import { looksLikeMessageExchange, messageChannels } from "@/lib/message-exchange";
import { attributedMeeting, hasAssignableExport, exportAssignment, framedMeeting, framedDay, isPersonName } from "@/lib/framed-meeting";

import RelatedMomentNotice from "./moments/RelatedMomentNotice";
import type { EarlierMoment } from "@/lib/related-moment";

type Clarify = Extract<HomeCapturePlan, { state: "clarify" }>;

/** Preview only the selected local file. Release its temporary URL on removal,
 * replacement or navigation; no network request or persistent browser storage. */
function AttachmentThumbnail({file}: {file:File}) {
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    const url=URL.createObjectURL(file);
    if(image.current) image.current.src=url;
    return () => URL.revokeObjectURL(url);
  }, [file]);
  // eslint-disable-next-line @next/next/no-img-element
  return <img ref={image} alt="Attached image preview" className="size-16 shrink-0 rounded-lg border border-stone-200 bg-white object-contain" />;
}

type Turn = {draftScope?:string;planOffer?:SavedPlanOffer;earlier?:EarlierMoment; user:string; message:string; href?:string; answer?:PersonEntryAnswer; personId?:string};
export type ComposerHandle = { rememberNote: () => void; draftStatement: (draft: StatementDraft) => void; draftHomeCity: () => void; start: (starter: Starter) => void; unfinished: () => boolean; task: string };
const prompts: Record<Starter, string> = {
  "Add someone": "Enter their name",
  "Prepare for a conversation": "Who are you meeting?",
  "Find someone in my network": "What experience are you looking for?",
  "Remember something": "What would you like me to remember?",
};
const kinds: Array<{ value: "conversation" | "note" | "moment"; label: string }> = [
  { value: "note", label: "My own note" },
  { value: "moment", label: "Personal thought or moment" },
  { value: "conversation", label: "Pasted conversation or transcript" },
];

/** One Save, one concrete question only if the meaning needs clarification. */
export default function HomeCapture({
  people, contextRelationshipId: originPersonId, moments = false, compact = false, captureAvailable = true, questionAvailable = false, networkQuestionAvailable = false, focused, originLabel, onRemembered, onEngage, onFinish, onInspect, ref,
}: {
  people: HomePersonChoice[];
  contextRelationshipId?: string;
  compact?: boolean;
  moments?: boolean;
  captureAvailable?: boolean;
  questionAvailable?: boolean;
  networkQuestionAvailable?: boolean;
  focused: boolean;
  originLabel: string;
  onEngage: () => void;
  onRemembered: () => void;
  onFinish: () => void;
  onInspect: (href: string) => void;
  ref: Ref<ComposerHandle>;
}) {
  const router = useRouter();
  const inputId = useId();
  const [dialogue,setDialogue] = useState<DialogueContext>({});
  const [history,setHistory] = useState<Turn[]>([]);
  const [explicitRemember,setExplicitRemember] = useState(false);
  const [statement,setStatement] = useState<StatementDraft>();
  const [momentUrl,setMomentUrl] = useState("");
  const [useRoleForHome,setUseRoleForHome] = useState(false);
  const pasted = useRef(false);
  const [considerMoment,setConsiderMoment] = useState(false);
  const contextRelationshipId = originPersonId ?? dialogue.personId;
  const contextPersonLabel = people.find((person) => person.id === contextRelationshipId)?.label ?? "";
  const [draftPerson,setDraftPerson] = useState<HomePersonChoice>();
  const [text, setText] = useState("");
  const turnsEnd = useRef<HTMLLIElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [photo, setPhoto] = useState<File | null>(null);
  const [importNotice, setImportNotice] = useState("");
  const [textRange,setTextRange] = useState<AttachedRange|null>(null);
  const sending = useRef(false);
  const [importedTextFile, setImportedTextFile] = useState(false);
  const [importing, setImporting] = useState(false);
  const [draggingFile, setDraggingFile] = useState(false);
  const dragDepth = useRef(0);
  const [clarification, setClarification] = useState<Clarify | null>(null);
  const [choices, setChoices] = useState<HomeCaptureChoices>({});
  const [personSearch, setPersonSearch] = useState("");
  const [saving, startSave] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [reply, setReply] = useState<PersonEntryAnswer | null>(null);
  const [contactReview,setContactReview]=useState<ContactEditReview|null>(null);
  const currentPersonLabel = choices.relationshipId && choices.relationshipId !== contextRelationshipId
    ? choices.relationshipId === "__new__" ? choices.newPersonLabel?.trim() || "Someone new" :
      people.find((person) => person.id === choices.relationshipId)?.label ?? contextPersonLabel
    : contextPersonLabel;
  // Reuse this key after network uncertainty; never create another record on retry.
  const submissionRef = useRef<string | null>(null);
  const attachmentRef = useRef<HTMLInputElement>(null);
  const localFrame = framedMeeting(text) ?? exportAssignment(text,contextPersonLabel || undefined,undefined,true);
  const canResolveMeeting = looksLikeMessageExchange(text) || !!localFrame || hasAssignableExport(text);
  const granolaRequest = !originPersonId && !moments && !photo && !importedTextFile && !clarification &&
    !contactReview && /^import (?:a |my )?granola (?:conversation|meeting)[.!]?$/i.test(text.trim());
  const localTurn = networkQuestionAvailable && !photo && (!importedTextFile || canResolveMeeting || !!clarification) && (moments || !!dialogue.awaiting || !!dialogue.household || (!!contextRelationshipId && (!!householdStatement(text) || !!localContactProposal(text,contextPersonLabel) || !!contactReview)) || !!dialogue.network ||
    connectionRequest.test(text.trim()) || reportsRoleAcceptance(text) || canResolveMeeting || !!clarification || !!starterFor(text) || personalNote.test(text) || addPattern.test(text) || prepPattern.test(text) || integrationTerm.test(text) || /^my moment:/i.test(text));
  const canSubmit = statement ? authoredNoteEligible(text) && !pasted.current && text.trim().length <= (statement.mode === "revise" && statement.planDay ? 140 : 3000) : granolaRequest || localTurn || composerSubmissionAvailable({text,captureAvailable,questionAvailable,networkQuestionAvailable,
    hasContext:!!contextRelationshipId,hasPhoto:!!photo,importedTextFile});
  const canRemember = !moments && !photo && !clarification && !contactReview && !importedTextFile &&
    !pasted.current && !dialogue.awaiting && !dialogue.network && authoredNoteEligible(text);
  const rememberByDefault = (!canSubmit || explicitRemember) && canRemember;
  const networkOnly = !captureAvailable && networkQuestionAvailable;
  const unavailableMessage = networkOnly
    ? "Local tools are available. General AI extraction and image interpretation are unavailable."
    : "This request is unavailable in the current environment.";
  // Optional browser-local preview only; the server independently validates
  // the submitted date against the configured user-local day.
  const localDay=new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const knownMeeting=!photo&&!clarification&&parseMeetingExport(text);
  const frame = clarification ? framedMeeting(text) ?? exportAssignment(text,currentPersonLabel || choices.newPersonLabel) : null;
  const previewTurns = frame && attributedMeeting(frame);
  const details = previewTurns ? extractAttributedTurns(previewTurns).extraction.durableFacts.slice(0,3) : [];
  const proposedDay=knownMeeting?meetingHeaderDay(text,localDay):null;
  const showDate=!!proposedDay&&(!proposedDay.assumedYear||recentAssumedMeetingDay(proposedDay.day,localDay));

  const lastWord = text.trim().split(/\s+/).at(-1);
  const inlineReference = moments && !photo && !importedTextFile && validSourceReference(lastWord) ? lastWord : "";
  const task = explicitRemember ? "Remember" : statement ? statementPrompt(statement) : dialogue.awaiting ?? (dialogue.network ? "Network search" : currentPersonLabel || originLabel);
  const prompt = explicitRemember ? (currentPersonLabel ? "Something about "+currentPersonLabel+"…" : "Someone you met, something that happened…") : statement ? statementPrompt(statement) : clarification?.question ?? (contactReview ? "Review the contact changes" :
    dialogue.awaiting ? prompts[dialogue.awaiting] :
    dialogue.introductionSource ? "How did you meet?" : dialogue.offeredGmail ? "Would you like to review Gmail?" :
    currentPersonLabel ? "Ask or update · " + currentPersonLabel :
    moments ? "What would you like me to remember?" : "Someone you met, something that happened…");
  useEffect(() => {
    if (!focused || saving || importing) return;
    const field = clarification && formRef.current?.querySelector<HTMLElement>("select, input");
    (field || inputRef.current)?.focus({preventScroll:true});
    if (field) field.scrollIntoView({block:"nearest"});
    else turnsEnd.current?.scrollIntoView({block:"nearest"});
  }, [focused, saving, importing, clarification]);

  function remember(user:string,message:string,href?:string,answer?:PersonEntryAnswer,earlier?:EarlierMoment,planOffer?:SavedPlanOffer) {
    setHistory(previous=>[...previous.slice(-5),{user,message,href,answer,earlier,planOffer,draftScope:answer?.connections ? crypto.randomUUID() : undefined,personId:contextRelationshipId}]);
  }
  function changeText(next: string) {
    setContactReview(null);
    setReply(null);
    if (textRange) setTextRange(next.trim() ? editedAttachment(textRange,text,next) : null);
    setText(next);
    setDraftPerson(previous => next || photo ? previous ?? people.find(person=>person.id===contextRelationshipId) : undefined);

    if (!next.trim()) {setImportedTextFile(false); pasted.current = false;}
    setUseRoleForHome(false);
    setConsiderMoment(false);
    setClarification(null);
    setChoices({});
    setPersonSearch("");
    setImportNotice("");
    setError(null);
    submissionRef.current = null;
  }

  function attachPhoto(file: File) {
    setContactReview(null);
    setPhoto(file);
    setDraftPerson(previous=>previous ?? people.find(person=>person.id===contextRelationshipId));

    setClarification(null);
    setChoices({});
    setError(null);
    setImportNotice("");
    setReply(null);
    submissionRef.current = null;
  }

  function pasteAttachment(event: ClipboardEvent<HTMLTextAreaElement>) {
    pasted.current = true;
    const pastedFile=clipboardPhoto(event.clipboardData);
    if (pastedFile.kind === "none") return; // Ordinary text paste is unchanged.
    event.preventDefault();
    if (saving || importing) return;
    if (pastedFile.kind === "unsupported") {
      setError(pastedFile.message);
      return;
    }
    void acceptAttachment(pastedFile.file);
  }

  function enterDropArea(event: DragEvent<HTMLElement>) {
    if (!hasFileDrag(event.dataTransfer)) return;
    event.preventDefault();
    dragDepth.current += 1;
    setDraggingFile(true);
  }

  function overDropArea(event: DragEvent<HTMLElement>) {
    if (!hasFileDrag(event.dataTransfer)) return;
    // Prevent the browser from navigating to or inserting a file path.
    event.preventDefault();
    event.dataTransfer.dropEffect = saving || importing || photo ? "none" : "copy";
    setDraggingFile(true);
  }

  function leaveDropArea() {
    if (dragDepth.current > 0) dragDepth.current -= 1;
    if (dragDepth.current === 0) setDraggingFile(false);
  }

  function dropAttachment(event: DragEvent<HTMLElement>) {
    dragDepth.current = 0;
    setDraggingFile(false);
    const dropped = droppedCaptureFile(event.dataTransfer);
    if (dropped.kind === "none") {pasted.current = true; return;} // Ordinary dragged text is unchanged.
    event.preventDefault();
    event.stopPropagation();
    if (saving || importing) return;
    if (dropped.kind === "unsupported") {
      setError(dropped.message);
      return;
    }
    void acceptAttachment(dropped.file);
  }

  function chooseAttachment(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) void acceptAttachment(file);
  }

  async function acceptAttachment(file: File) {
    if (saving || importing || statement) return;
    if (photo || importedTextFile) {
      setError("Remove the existing attachment before adding another.");
      return;
    }
    onEngage();
    const choice = classifyCaptureAttachment(file);
    if (choice.kind === "unsupported") {
      setError(choice.message);
      return;
    }
    if (choice.kind === "photo") {
      attachPhoto(file);
      return;
    }
    // Hold the original scope while an asynchronous file read is in flight,
    // including when navigating with an otherwise empty draft.
    setDraftPerson(previous=>previous ?? people.find(person=>person.id===contextRelationshipId));
    setImporting(true);

    try {
      const imported = await file.text();
      if (!imported.trim() || imported.includes("\u0000") || imported.length + text.length + 2 > 80_000) {
        throw new Error("Invalid text input.");
      }
      const next = text ? text + "\n\n" + imported : imported;
      changeText(next);
      setTextRange({name:file.name,start:text.length,end:next.length});
      setPhoto(null);
      setImportNotice("");
      setImportedTextFile(true);
    } catch {
      setError("Couldn't read that text file. Nothing was saved.");

    } finally {
      setImporting(false);
    }
  }

  function saveMyNote() {
    if (!canRemember || sending.current || saving || importing) return;
    onEngage();
    setError(null);
    sending.current = true;
    startSave(async () => {
      try {
        submissionRef.current ??= crypto.randomUUID();
        const scope = draftPerson ?? (contextRelationshipId ? {id:contextRelationshipId,label:contextPersonLabel} : null);
        const destination = await rememberWords(text, submissionRef.current, scope);
        changeText("");
        onRemembered();
        router.push(destination);
      } catch {
        setError("Save could not be confirmed. Check the person and retry with your draft.");
      } finally { sending.current = false; }
    });
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (statement) {
      if (!canSubmit || sending.current) return;
      sending.current = true;
      setError(null);
      startSave(async () => {
        try {
          submissionRef.current ??= crypto.randomUUID();
          const href = await saveStatement(statement, text, submissionRef.current);
          remember("My wording", "Saved your wording.", href);
          setStatement(undefined);
          changeText("");
          // The write already revalidates the layout and returns the current receipt.
        } catch {
          setError("The change could not be confirmed. Your draft is here. Check the saved record before trying again.");
        } finally { sending.current = false; }
      });
    } else if (rememberByDefault) saveMyNote();
    else send(text);
  }
  function send(text:string, starter = false) {
    if (!starter && granolaRequest && !saving && !importing) { changeText(""); router.push("/home/granola"); return; }
    const namedActivity = prepPattern.exec(text)?.[1] ?? addPattern.exec(text)?.[1];
    const searching = dialogue.network || dialogue.awaiting === "Find someone in my network";
    const generalStarter = !originPersonId && !moments && !clarification && !photo && !importedTextFile &&
      !/[\r\n]/.test(text) && (!!starterFor(text) || (!searching && namedActivity && isPersonName(namedActivity)) ||
        (integrationTerm.test(text) && /^(?:who|find|do I know)\b/i.test(text)));
    onEngage();
    if (sending.current || saving || importing || (!canSubmit && !starter)) return;
    if (photo && searching && !starter) {
      setError("Remove the photo to continue your network search.");
      return;
    }
    if (photo && text.trim().length > 1500) {
      setError("Keep the note with a photo under 1,500 characters.");
      return;
    }
    if (!photo && !text.trim()) {
      setError("Write something or choose a photo.");
      return;
    }
    if (!photo && text.trim().length > 80_000) {
      setError("This input is longer than 80,000 characters. Your full text is still here; nothing was submitted.");
      return;
    }
    if (clarification &&
        ((clarification.field === "kind" && !choices.kind) ||
         (clarification.field === "person" && (!choices.relationshipId ||
           (clarification.kind === "conversation" && choices.relationshipId === "__new__" && !choices.newPersonLabel?.trim()))) ||
         (clarification.field === "speaker" && !choices.ownerSpeaker) ||
         (clarification.field === "date" && !choices.interactionDate))) {
      setError("Answer the question before saving.");
      return;
    }

    setError(null);
    setReply(null);
    function userLabel(question = false, privateNote = false, contextualReply = false) {
      if (clarification) return {
        speaker:"Assigned the speaker labels", date:"Confirmed the conversation date",
        channel:"Selected the message source", overlap:"Confirmed a separate exchange",
        person:"Confirmed the participant", kind:"Confirmed the material type",
      }[clarification.field];
      return dialogueInputLabel(text, {
        photo:!!photo, file:importedTextFile, pasted:pasted.current,
        privateNote:privateNote || (moments && !useRoleForHome) || dialogue.awaiting === "Remember something",
        awaitingName:dialogue.awaiting === "Prepare for a conversation" || dialogue.awaiting === "Add someone" ||
          (!!searching && people.some(p => [p.label,p.label.split(/\s+/)[0]].some(n=>n.toLowerCase()===text.trim().toLowerCase()))),
        personQuestion:question && !!contextRelationshipId, contextualReply,
      });
    }
    function finish(destination: string, message = "Saved.", next?: DialogueContext, earlier?:EarlierMoment, planOffer?:SavedPlanOffer) {
      const label = userLabel(false, destination.startsWith("/moments?saved="), !!dialogue.introductionSource && destination.includes("?evidence="));
      setContactReview(null);
      setDraftPerson(undefined);
      setText(""); setTextRange(null); setPhoto(null); setClarification(null); setChoices({});
      setImportedTextFile(false); setImportNotice(""); submissionRef.current = null;

      const personId = /^\/relationships\/([^/?#]+)/.exec(destination)?.[1];
      const linked = people.find(person=>person.id===personId);
      setDialogue(next ?? (linked ? {personId:linked.id,personLabel:linked.label} : {}));
      setMomentUrl(""); setConsiderMoment(false); setUseRoleForHome(false); pasted.current = false;
      const target=destination.startsWith("/moments?saved=") && !destination.includes("#")
        ? destination+"#moment-"+encodeURIComponent(new URL(destination,window.location.origin).searchParams.get("saved")!) : destination;
      remember(label,message,target,undefined,earlier,planOffer);
      router.refresh();
    }
    sending.current=true;
    startSave(async () => {
      try {
        if (!submissionRef.current) submissionRef.current = crypto.randomUUID();
        if (photo) {
          const form = new FormData();
          form.set("note", text);
          form.set("photo", photo);
          if (draftPerson) form.set("expectedPersonLabel",draftPerson.label);
          form.set("submissionId",submissionRef.current);
          const result = await saveHomePhotoInput(form, contextRelationshipId);
          finish(result.destination,result.replayed ? "This photo submission already has a saved receipt." : "Photo memory saved.");
          return;
        }
        const result = await submitHomeText({
          // The user sees the complete proposed assignments before pressing
          // Apply changes. Submit exactly that explicit confirmation using the
          // existing scoped parser and same retry ID, not model write authority.
          text:contactReview?.confirmationText??text,
          submissionId: submissionRef.current, choices, importedTextFile, pasted:pasted.current,
          contextRelationshipId: generalStarter ? undefined : contextRelationshipId,
          dialogue:generalStarter ? {} : draftPerson ? {...dialogue,personId:draftPerson.id,personLabel:draftPerson.label} : dialogue,
          moments, momentUrl:momentUrl || inlineReference, considerMoment, useRoleForHome,
        });
        if (result.state === "failed") {
          setError(result.message);
          return;
        }
        if(result.state==="contact-review"){
          setContactReview(result);
          setClarification(null);setChoices({});
          return;
        }
        if (result.state === "answer") {
          // Retained input is already visible above. Do not repeat the full
          // rejected transcript before showing the explanation.
          setReply(result.retainInput ? result : null);
          setClarification(null);
          setChoices({});
          if (!result.retainInput) {
            const next = "dialogue" in result ? result.dialogue : undefined;
            setDialogue(next ?? (contextRelationshipId && !generalStarter
              ? {personId:contextRelationshipId, personLabel:contextPersonLabel} : {}));
            const link = "gmailHref" in result ? result.gmailHref : "personHref" in result ? result.personHref : undefined;
            const plainRecall = /^(?:what|when|who|where) (?:is|was|are|were) their (?:spouse[’']s name|birthday|email|home|job title|interests)\?$/i.test(text.trim());
            remember(userLabel(result.evidence.length > 0 || plainRecall || (!!contextRelationshipId && text.trim().endsWith("?")), false, !!next && typeof next === "object" && "household" in next && !!next.household), result.message, typeof link === "string" ? link : undefined, result);
            setDraftPerson(undefined);
            pasted.current = false;
            setText(""); setTextRange(null); setImportNotice(""); setImportedTextFile(false); submissionRef.current=null;
          }
          return;
        }
        if (result.state === "clarify") {
          remember(userLabel(),result.question);
          setClarification(result);
          setChoices(result.choices);
          return;
        }
        finish(result.destination,"message" in result ? result.message : undefined,"dialogue" in result ? result.dialogue : undefined,"relatedMoment" in result ? result.relatedMoment : undefined,"planOffer" in result ? result.planOffer : undefined);
      } catch {
        // The write may have committed before an error was returned. Keep the
        // same input + submission ID so retry is safe for textual captures.
        setError(contextRelationshipId ? "The request could not be confirmed. Your input is still here; check the record before retrying." : "Save could not be confirmed. Check the saved record before retrying.");
      } finally { sending.current=false; }
    });
  }

  useImperativeHandle(ref, () => ({
    rememberNote: () => setExplicitRemember(true),
    draftStatement: draft => { if (moments) { setStatement(draft); changeText(draft.mode === "revise" ? draft.description : ""); } },
    draftHomeCity: () => { if (originPersonId && !text) changeText("Home location: "); },
    start: starter => send(starter, true), task,
    unfinished: () => !!(saving || importing || statement || text || photo || clarification || contactReview || momentUrl ||
      considerMoment || dialogue.household || dialogue.awaiting || dialogue.introductionSource || dialogue.offeredGmail),
  }));

  const connectionTurn = history.at(-1);
  if(focused && connectionTurn?.answer?.paragraphs && connectionTurn.href?.includes("?prepare=1")) return <section className="ra-task-page ra-result">
    <button className="ra-back" onClick={onFinish}>‹ Return to {originLabel}</button>
    <p className="ra-caption">Conversation briefing</p>
    <h1 className="ra-display">Prepare with {people.find(p=>connectionTurn.href?.startsWith("/relationships/"+encodeURIComponent(p.id)+"?"))?.label ?? "this person"}</h1>
    <div className="ra-agent-turn" onClickCapture={e=>{const link=e.target instanceof Element && e.target.closest("a");if(link && !e.metaKey && !e.ctrlKey && !e.shiftKey)onInspect(link.href);}}>
      <AnswerSources answer={connectionTurn.answer} personId={connectionTurn.personId}/>
      <Link className="ra-action-link" href={connectionTurn.href}>View record</Link>
    </div>
  </section>;
  if (focused && connectionTurn?.answer?.connections?.length) return <section className="ra-task-page ra-result" onClickCapture={event=>{
    const link=event.target instanceof Element && event.target.closest("a");
    if(link && !event.metaKey && !event.ctrlKey && !event.shiftKey)onInspect(link.href);
  }}>
    <button className="ra-back" onClick={onFinish}>‹ Return to {originLabel}</button>
    <p className="ra-quote">{connectionTurn.user}</p><h1 className="ra-display">{connectionTurn.answer.connections.length} people came to mind.</h1>
    <div className="ra-agent-turn"><AnswerSources answer={connectionTurn.answer} scope={connectionTurn.draftScope}/></div>
    <button className="ra-inline-link" onClick={()=>setHistory([])}>Ask another question</button>
  </section>;

  return (
    <section aria-label={currentPersonLabel ? "Remember something about " + currentPersonLabel : "Remember something"}
      onClickCapture={event => {
        const link = event.target instanceof Element && event.target.closest("a");
        if (link && !event.defaultPrevented && !event.metaKey && !event.ctrlKey && !event.shiftKey) onInspect(link.href);
      }} onDragEnter={enterDropArea} onDragOver={overDropArea} onDragLeave={leaveDropArea} onDrop={statement ? e => e.preventDefault() : dropAttachment}
      className={"ra-dialogue relative mb-5 " + (explicitRemember ? "ra-remember-task " : "") +
        (draggingFile ? "border-stone-500 ring-2 ring-stone-300" : "border-stone-300")}>
      {draggingFile && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-xl bg-white/85 p-4 text-center">
          <span className="rounded-xl border border-stone-300 bg-white px-4 py-3 text-sm font-medium text-stone-700 shadow-sm">
            {saving || importing ? "Finish the current request first" : photo ? "Remove the attached image first" : "Drop an image or text file"}
          </span>
        </div>
      )}
      {focused && <header className="ra-task-heading">
        <div className="flex items-center gap-2">{contextRelationshipId && currentPersonLabel && <PersonAvatar id={contextRelationshipId} name={currentPersonLabel} />}<h1>{task === "Home" ? "Conversation" : task === "You" ? "Your moment" : task}</h1></div>
        <button type="button" className="ra-inline-link" onClick={onFinish}>Return to {originLabel}</button>
      </header>}
      {history.length > 0 && <ol className="ra-turns" aria-live="polite" aria-label="Session replies">
        {history.map((item,index)=><li key={index} ref={index===history.length-1 ? turnsEnd : undefined}>
          <p className="ra-user-turn"><strong>You</strong> {item.user}</p>
          <div className="ra-agent-turn"><strong>Assistant</strong> {item.answer?.paragraphs ? null : item.message} {item.href && <Link href={item.href} className="ra-inline-link underline">{item.href.startsWith("/moments?saved=")?"View saved moment":"View record"}</Link>}{item.planOffer && <SavedPlanReview offer={item.planOffer}/>} {item.earlier && <RelatedMomentNotice earlier={item.earlier}/>} {item.answer && <AnswerSources answer={item.answer} personId={item.personId}/>}</div></li>)}
      </ol>}
      {focused && !explicitRemember && originPersonId && !history.length && <p className="ra-scoped-hint">
        Ask about a saved memory or update contact details. Try “Email: name@example.test” or “Title: Studio Director”.
        {!captureAvailable && " Free-form AI edits are unavailable offline."}
      </p>}
      <form ref={formRef} className="ra-composer border p-2" onSubmit={submit}
        data-expanded={!!(photo || clarification || contactReview || importNotice || showDate || moments || text.length > 100 || text.includes("\n"))}>
        {clarification && !photo && (
          <div className="mx-2 mb-3 space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:mx-3"
            aria-live="polite">
            <div className="flex justify-end">
              <button type="button" disabled={saving} className="text-xs underline" onClick={()=>{changeText("");setDialogue({});inputRef.current?.focus();}}>Discard draft</button></div>
            {clarification.field === "speaker" && <label className="block text-sm">Your speaker label
              <select value={choices.ownerSpeaker ?? ""} className="block mt-1 p-2 border rounded" onChange={e=>setChoices({...choices,ownerSpeaker:e.target.value})}>
                <option value="">Choose your label</option>
                {clarification.speakerOptions?.map(label=><option key={label}>{label}</option>)}
              </select></label>}
            {clarification.field === "kind" && (
              <label className="block">
                <span className="sr-only">Material type</span>
                <select value={choices.kind ?? ""} disabled={saving}
                  onChange={(event) => setChoices((previous) => ({
                    ...previous,
                    kind: event.target.value as HomeCaptureChoices["kind"],
                  }))}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm">
                  <option value="">Choose one</option>
                  {kinds.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
              </label>
            )}
            {clarification.field === "person" && (
              <>
                {choices.newPersonLabel && <p>{choices.newPersonLabel} · {frame ? framedDay(frame,localDay).suggested || "Date to confirm" : "New person"}</p>}
                {details.length>0 && <ul>{details.map((fact,i)=><li key={i}>{fact.label} · {fact.value}</li>)}</ul>}
                <label className="block text-sm text-stone-700">
                  Search saved people
                  <input type="search" value={personSearch} disabled={saving} onChange={event => setPersonSearch(event.target.value)}
                    placeholder="Search by name" className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" />
                </label>
                <label className="block">
                  <span className="sr-only">Person</span>
                  <select value={choices.relationshipId ?? ""} disabled={saving}
                    onChange={(event) => setChoices((previous) => ({
                      ...previous, relationshipId: event.target.value,
                    }))}
                    className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm">
                    <option value="">Choose a person</option>
                    {people.filter(person => person.id === choices.relationshipId || person.label.toLowerCase().includes(personSearch.trim().toLowerCase()))
                      .sort((a,b)=>a.label.localeCompare(b.label)).slice(0,20).map((person) =>
                      <option key={person.id} value={person.id}>{person.label}</option>)}
                    {choices.reviewedConversationSource !== "messages" && <option value="__new__">{clarification.kind === "conversation"
                      ? "Someone new" : "Someone new (review the new record afterward)"}</option>}
                  </select>
                </label>
                {clarification.kind === "conversation" && choices.relationshipId === "__new__" && (
                  <label className="block text-sm text-stone-700">
                    Name
                    <input type="text" value={choices.newPersonLabel ?? ""} maxLength={120} disabled={saving}
                      onChange={(event) => setChoices((previous) => ({ ...previous, newPersonLabel: event.target.value }))}
                      className="mt-1 w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm"
                      placeholder="Name of the person in this conversation" />
                  </label>
                )}
              </>
            )}
            {clarification.field === "date" && (
              <label className="block">
                <span className="sr-only">Conversation date</span>
                <input type="date" value={choices.interactionDate ?? ""} disabled={saving}
                  onChange={(event) => setChoices((previous) => ({
                    ...previous, interactionDate: event.target.value,
                  }))}
                  className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm" />
              </label>
            )}
          </div>
        )}


        <label className="sr-only" htmlFor={inputId}>{prompt}</label>
        <textarea
          id={inputId} ref={inputRef} value={text}
          onChange={(event) => { onEngage(); changeText(event.target.value); }}
          onPaste={statement ? e => { e.preventDefault(); setError("Type your own wording here. Use conversation review for copied material."); } : pasteAttachment}
          onKeyDown={(event) => {
            // Do not implicitly approve AI-proposed changes by typing Enter.
            if(contactReview)return;
            if (!shouldSubmitComposerKey({key:event.key,shiftKey:event.shiftKey,isComposing:event.nativeEvent.isComposing,keyCode:event.nativeEvent.keyCode})) return;
            event.preventDefault();
            if (!saving && !importing && (canSubmit || rememberByDefault) && (text.trim() || photo)) event.currentTarget.form?.requestSubmit();
          }}
          rows={compact || text.length < 80 && !text.includes("\n") ? 1 : 4} disabled={saving || importing}
          placeholder={prompt}
          className="ra-composer-input w-full resize-y px-2 py-2 text-base leading-relaxed disabled:opacity-70"
        />

        {!photo && !moments && (clarification?.field === "channel" || !clarification && text.includes("\n") && !localFrame && !knownMeeting && !/^(WhatsApp|iMessage|SMS|Messages)\b/i.test(text.trimStart())) &&
          <label className="mx-2 block text-sm">Copied message source
            <select value="" className="ml-2 rounded border p-1" onChange={e=>{if(e.target.value) changeText(e.target.value+"\n"+text);}}>
              <option value="">Select if this is a message exchange</option>
              {messageChannels.map(channel=><option key={channel}>{channel}</option>)}
            </select>
          </label>}
        {!photo && text.length > 80_000 && (
          <p role="status" className="mx-3 mb-3 text-xs text-stone-600">
            {text.length.toLocaleString()} characters; the current limit is 80,000. Your text has not been shortened.
          </p>
        )}

        {photo && (
          <div className="mx-2 mb-3 flex flex-wrap items-center gap-3 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs sm:mx-3">
            <AttachmentThumbnail file={photo} />
            <span className="min-w-0 break-all font-medium text-stone-700">Image: {photo.name || "Clipboard image"}</span>
            <button type="button" disabled={saving || importing} onClick={() => { setPhoto(null); if (!text) setDraftPerson(undefined); setError(null); }}
              className="font-medium text-stone-500 underline-offset-4 hover:underline">Remove</button>
          </div>
        )}
        {importedTextFile && textRange && <div className="flex items-center justify-between gap-2 px-2 text-sm">
          <span className="min-w-0 break-all">Text file · {textRange.name}</span>
          <button type="button" disabled={saving || importing} className="underline" onClick={() => {
            changeText(text.slice(0,textRange.start)+text.slice(textRange.end));
            setImportedTextFile(false); setTextRange(null); inputRef.current?.focus();
          }}>Remove text file</button>
        </div>}
        {importNotice && <p className="mx-3 mb-3 text-xs text-stone-500" role="status">{importNotice}</p>}

        {showDate&&proposedDay&&<div className="flex flex-wrap items-center justify-between gap-2 px-3 py-1 text-xs text-stone-500">
          <span>Meeting date{proposedDay.assumedYear&&!choices.interactionDate?" (assumed year)":""}</span>
          <input aria-label="Meeting date" type="date" className="rounded border border-stone-200 bg-transparent px-2 py-1 text-stone-700"
            value={choices.interactionDate||proposedDay.day} max={localDay} disabled={saving||importing}
            onChange={event=>setChoices(current=>({...current,interactionDate:event.target.value}))} />
        </div>}
        {contactReview&&!photo&&<div className="mx-2 mb-3 space-y-2 rounded-xl border border-stone-200 bg-stone-50 p-4 sm:mx-3" aria-live="polite">
          <p className="text-sm font-medium text-stone-900">Update {contactReview.personLabel}&apos;s contact details?</p>
          <dl className="space-y-1 text-sm text-stone-700">{contactReview.updates.map(update=><div key={update.field} className="flex flex-wrap items-baseline gap-2">
            <dt className="font-medium">{update.field==="Location"?"Home location":update.field}</dt>
            <dd className="break-all">{update.value}</dd>
          </div>)}</dl>
          <p className="text-xs text-stone-500">Earlier observations will be retained. Nothing has changed yet.</p>
          <button type="button" disabled={saving||importing} className="text-xs font-medium text-stone-600 underline underline-offset-4"
            onClick={()=>{setContactReview(null);setError(null);submissionRef.current=null;}}>Cancel review</button>
        </div>}
        {inlineReference && !momentUrl && <p className="px-2 text-xs">The link at the end will be saved as this moment’s reference.</p>}
        {moments && !statement && !photo && reportsRoleAcceptance(text) && <label className="block px-3 py-2 text-sm">
          <input type="checkbox" checked={useRoleForHome} onChange={e=>setUseRoleForHome(e.target.checked)}/>
          {" "}Record this role update for Home suggestions
        </label>}
        {moments && !statement && !useRoleForHome && <details className="text-sm p-2">
          <summary>{considerMoment ? "Private connection review allowed for this moment" : "Options for this moment"}</summary>
          <label className="block mt-2">Reference link <input type="url" maxLength={2048} value={momentUrl} onChange={e=>setMomentUrl(e.target.value)} className="border rounded p-1" /></label>
          <label className="block mt-2"><input type="checkbox" checked={considerMoment} onChange={e=>setConsiderMoment(e.target.checked)} /> Allow private connection review for this moment</label>
        </details>}
        {statement && <p className="px-2 text-sm">{statement.mode === "declare" ? "Private · declared by you" : statement.planDay ? "Saving authorizes this revised plan for Home on " + statement.planDay + "." : "The saved date and review preference are preserved."}</p>}
            <input ref={attachmentRef} type="file" accept={captureAttachmentAccept}
              onChange={chooseAttachment} disabled={saving || importing} className="hidden" />
            <button type="button" hidden={!!statement} disabled={saving || importing || !!statement}
              aria-label="Attach a photo or text file"
              title="Attach or drop a photo or text file, or paste an image (JPEG, PNG, WebP, TXT, MD, CSV)"
              onClick={() => attachmentRef.current?.click()}
              className="ra-attach flex size-11 items-center justify-center rounded-full border border-stone-200 text-lg leading-none text-stone-600 hover:border-stone-400 hover:text-stone-900 disabled:opacity-40">
              <span aria-hidden="true">+</span>
            </button>

          <button type="submit" disabled={saving || importing || (!canSubmit && !rememberByDefault)}
            aria-label={statement ? "Save wording" : rememberByDefault?"Remember my note":contactReview?"Apply contact changes":clarification?.field==="overlap"?"Save separately":clarification?"Continue":"Submit request"}
            aria-busy={saving || importing}
            title={!canSubmit && !rememberByDefault ? unavailableMessage : undefined}
            aria-describedby={!canSubmit && !rememberByDefault && (text.trim() || photo) ? inputId+"-availability" : undefined}
            className="ra-primary-button px-4 py-2.5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50">
            {importing ? "Reading…" : saving ? "Working…" : contactReview?"Apply changes":clarification?.field==="overlap"?"Save separately":clarification ? "Continue" : null}
            {!saving && !importing && !clarification&&!contactReview
              ? <span aria-hidden="true" className="leading-none">{statement ? "Save" : rememberByDefault ? "Remember" : "↑"}</span>
              : <span aria-hidden="true" className="ml-2">→</span>}
          </button>
        {focused && canRemember && !rememberByDefault && <div><button type="button" className="ra-inline-link underline px-2" disabled={saving || importing} onClick={saveMyNote}>Remember my note</button></div>}
      </form>

      {statement && text.trim() && !canSubmit && <p id={inputId+"-availability"} role="status" className="mt-2 px-3 text-sm">Enter a statement in your own words, up to {statement.mode === "revise" && statement.planDay ? "140" : "3,000"} characters.</p>}
      {!canSubmit && !rememberByDefault && !statement && (text.trim() || photo) && <p id={inputId+"-availability"} role="status" className="mt-2 px-3 text-sm">{unavailableMessage}</p>}
      {reply && <p role="status" className="mt-3 text-sm">{reply.message}</p>}
      {error && (
        <p role="alert"
          className="mt-3 rounded-xl border border-stone-300 bg-stone-100 px-4 py-3 text-sm text-stone-800">
          {error}
        </p>
      )}
    </section>
  );
}

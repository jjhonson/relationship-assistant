import {authoredMoment} from "./authored-moment";
import {connectedPreview,eligiblePlanDay} from "./connected-plan";
import {newFictionalReview} from "./fictional-review";
import {interpretTrigger,retrieveConnections} from "./connection-judgment";
import {connectionPerson,rankConnectionGroup} from "./connection-group";
import { connectionRequest, clarifiedName, addPattern, personalNote, prepPattern, starterFor, starterQuestions, type DialogueContext } from "./dialogue-intents";
import { localAnswer, prepareConversation } from "./dialogue-recall";
import { reportsRoleAcceptance } from "./meeting-observations";
import { isPersonName } from "./framed-meeting";
import { savedPlanBinding, privatePreparationContext, confirmHouseholdRole, addNamedPerson, saveHowWeMet, saveRoleUpdate, listCapturesForRelationship, savePersonalMoment } from "./relationship-store";
import type { RelationshipRecord } from "./relationship-record";
import { looksLikePastedConversation } from "./conversational-capture";
import { scopedInputGuard } from "./relationship-entry";
import { localCaptureEvidence } from "./capture-calendar";
import { personalGmailConfig, validPersonGmailId } from "./gmail/personal-session";
import { householdProposal, householdStatement } from "./household-clarification";
import { namedPeople } from "./home-identity";
import { networkDiscovery } from "./network-discovery";
import { localCityLookup } from "./geonames-local";

type Input = {text:string;submissionId:string;contextRelationshipId?:string;dialogue?:DialogueContext;moments?:boolean;momentUrl?:string;considerMoment?:boolean;useRoleForHome?:boolean;pasted?:boolean;importedTextFile?:boolean};
const continueWith = (message:string, dialogue:DialogueContext) => ({...localAnswer(message),dialogue});
export function canReviewGmail(personId:string) {
  return validPersonGmailId(personId) && process.env.RA_DATASET_MODE === "personal" && !!personalGmailConfig();
}

export async function handleDialogueTurn(input:Input, people:RelationshipRecord[], today:string, startingWrite:() => void) {
  const line = input.text.trim();
  const state = input.dialogue;
  const person = people.find(p => p.id === input.contextRelationshipId);
  if (state?.personId && (state.personId !== person?.id || state.personLabel !== person.personLabel)) {
    return {...localAnswer("The selected record changed. Reopen the person before continuing."),retainInput:true};
  }
  const searching = state?.awaiting === "Find someone in my network" || !!state?.network;
  if (looksLikePastedConversation(line) || input.importedTextFile) {
    return searching ? continueWith("Ask a short network question. This material was not saved.",state!) : null;
  }
  const starter = starterFor(line);
  if (starter && (!input.moments || starter==="Remember something")) return continueWith(starterQuestions[starter],{awaiting:starter});
  if (/^(?:stop|skip|never mind|no thanks)[.!]?$/i.test(line)) return continueWith("Okay.",{});
  if (!person && !input.moments && (searching || !state?.awaiting)) {
    const requested = connectedPreview() && connectionRequest.exec(line);
    if (requested) {
      const trigger=interpretTrigger("I want to "+requested[1]);
      const pool=trigger && retrieveConnections(trigger,people,today);
      const connections=pool && !pool.overflow ? rankConnectionGroup(pool.candidates).map(connectionPerson) : [];
      return {...localAnswer(connections.length ? "These saved experiences relate to your request." : "I couldn't find enough relevant evidence."),connections};
    }
    const result = networkDiscovery(line,people,today,state,localCityLookup);
    if (result) return result;
  }
  if (person && !input.moments && !searching) {
    const scope = {personId:person.id,personLabel:person.personLabel};
    if (state?.household && state.personId===person.id && /^yes[.!]?$/i.test(line)) {
      startingWrite();
      const source = await confirmHouseholdRole(person.id,person.personLabel,state.household,input.submissionId);
      return {state:"saved" as const, message:"Confirmed the household relationship.",dialogue:scope,
        destination:"/relationships/"+encodeURIComponent(person.id)+"?evidence="+encodeURIComponent(source)+"#saved-evidence"};
    }
    const proposal = householdProposal(person,line,today);
    if (proposal) return continueWith("Save "+proposal.name+" as "+person.personLabel+"’s "+proposal.role+"? Reply yes to confirm.",{...scope,household:proposal});
    if (householdStatement(line)) return localAnswer("I couldn’t match that name to a single unconfirmed household member on this record.");
  }
  if (person && ((state?.offeredGmail && /^yes[.!]?$/i.test(line)) || /^(?:yes,? )?(?:use |check |import from |look in )?gmail[.!?]?$/i.test(line))) {
    const available = canReviewGmail(person.id);
    return {...localAnswer(available ?
      "Review the person and search terms in the Gmail consent screen." : "Gmail enrichment is unavailable in this environment."),
      ...(available ? {gmailHref:"/relationships/"+encodeURIComponent(person.id)+"/gmail"} : {})};
  }
  if (person && /^(?:yes|no|okay|ok|sure)[.!]?$/i.test(line)) return localAnswer("Okay. You can ask about this person or add a memory.");
  if (reportsRoleAcceptance(line) && (!input.moments || input.useRoleForHome === true) && state?.awaiting !== "Remember something") {
    startingWrite();
    const event = await saveRoleUpdate(person?.id,person?.personLabel,input.submissionId,today);
    const names = new Intl.ListFormat("en").format(event.names);
    const peopleLabel = event.count > event.names.length ? event.count + " people" : names;
    const message = event.count
      ? "You said you’d update " + peopleLabel + " if you accepted a new role. " +
        (event.count === 1 ? "That reminder is" : "Those reminders are") + " in Worth your attention on Home."
      : "I’ve saved your role update.";
    return {state:"saved" as const,message,
      destination:event.href,dialogue:person ? {personId:person.id,personLabel:person.personLabel} : {}};
  }
  const introduction = /^(?:We (?:first )?met (at|through|during|in) |(At|Through|During|In) )([\p{L}][\p{L}\p{M} '-]{1,75})[.!]?$/u.exec(line);
  if (person && introduction && scopedInputGuard(line)==="none" &&
      (introduction[1] || person.sources.some(s=>s.id===state?.introductionSource && /^(?:profile|pasted):/.test(s.id))) &&
      !/\b(?:if|would|could|maybe|example|but|tomorrow|next week|said)\b/i.test(line)) {
    const value = "Met "+(introduction[1] || introduction[2]).toLowerCase()+" "+introduction[3];
    startingWrite();
    const sourceId = await saveHowWeMet(person.id,person.personLabel,input.submissionId,value);
    return {state:"saved" as const,message:"Saved how you met "+person.personLabel+".",destination:"/relationships/"+encodeURIComponent(person.id)+"?evidence="+encodeURIComponent(sourceId)+"#saved-evidence",
      dialogue:{personId:person.id,personLabel:person.personLabel}};
  }
  const prep = prepPattern.exec(line);
  if (prep || state?.awaiting === "Prepare for a conversation") {
    const label = prep ? prep[1] : clarifiedName(line);
    const name = label?.trim().toLowerCase();
    const pool = person ? [person] : people;
    const matches = name ? namedPeople(pool,name) : person ? [person] : [];
    if (matches.length !== 1 || (person && person.id !== matches[0].id)) return continueWith(
      matches.length > 1 ? "Which person did you mean? " + [...new Set(matches.slice(0,5).map(p => p.personLabel))].join(" or ") + ". If the full names match, open the intended record in People." :
        label ? "I couldn’t find that person here. What is their saved full name?" : "Who are you meeting?",{awaiting:"Prepare for a conversation"});
    const selected = matches[0];
    const captures = await listCapturesForRelationship(selected.id);
    return {...prepareConversation(localCaptureEvidence(selected,captures),captures,today,await privatePreparationContext(selected.id)),personHref:"/relationships/"+encodeURIComponent(selected.id)+"?prepare=1#preparation",dialogue:{personId:selected.id,personLabel:selected.personLabel}};
  }
  const add = addPattern.exec(line);
  if (!person && !input.moments && (add || state?.awaiting === "Add someone")) {
    const planned = /^I (?:plan to meet|have a meeting planned)/i.test(line);
    const name = planned ? (add?.[1] ?? "").replace(/ (?:tomorrow|next week|on (?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))$/i,"") : add?.[1] ?? line;
    if (!isPersonName(name)) return continueWith("What full name should I use?",{awaiting:"Add someone"});
    const matches = people.filter(p=>p.personLabel.toLowerCase()===name.toLowerCase());
    if (matches.length > 1) return localAnswer("Several people have that name. Choose their record in People.");
    if (matches.length && matches[0].id !== input.submissionId) return {...localAnswer("There is already a record for "+name+"."),
      personHref:"/relationships/"+encodeURIComponent(matches[0].id),dialogue:{personId:matches[0].id,personLabel:matches[0].personLabel}};
    startingWrite();
    const id = await addNamedPerson(name,input.submissionId);
    return {state:"saved" as const,destination:"/relationships/"+encodeURIComponent(id),dialogue:{personId:id,personLabel:name,...(!planned ? {introductionSource:"profile:"+id} : {})},message:"Created a record for "+name+"."+(planned ? "" : " How did you meet?")};
  }
  const explicitMoment = /^my moment:\s*([\s\S]+)$/i.exec(line) ?? personalNote.exec(line);
  if (!person && (input.moments || explicitMoment || state?.awaiting === "Remember something" && /^(?:I\b|My\b)/i.test(line))) {
    const note = explicitMoment?.[1] ?? line;
    if (looksLikePastedConversation(note) || /(?:^|\n)\s*(?:>|["“]|[\p{Lu}][\p{L} .-]{1,50}:)|\b(?:she|he|they) wrote:/iu.test(note) || scopedInputGuard(note) !== "none") {
      return {...localAnswer("Use your own words to save a private moment, or introduce a dated conversation with its speaker labels."),retainInput:true};
    }
    startingWrite();
    const saved = await savePersonalMoment({description:note,requestId:input.submissionId,url:input.momentUrl,
      consideration:input.considerMoment === true ? "consider-people" : "private"});
    const authored=authoredMoment(note,input.pasted);
    const message=authored ? (authored.plan?"I’ve saved your plan for ":"I’ve saved your memory of ")+authored.subject+" in Moments." : "Saved your moment.";
    let planOffer;
    const timing=authored?.timing;
    const statedDay=timing==="today" ? today : timing==="tomorrow" ? new Date(Date.parse(today)+86400000).toISOString().slice(0,10) : timing;
    if(connectedPreview() && authored?.plan && (!statedDay || eligiblePlanDay(statedDay,today)) && !saved.replayed && !saved.submissionDigest && saved.consideration==="private") {
      // A failed optional review must not change the receipt for an already saved note.
      const handle=await newFictionalReview("saved-plan",{id:saved.id,binding:savedPlanBinding(saved)}).catch(()=>null);
      if(handle) planOffer={handle,today,statedDay,lastDay:new Date(Date.parse(today)+14*86400000).toISOString().slice(0,10)};
    }
    return {state:"saved" as const,destination:"/moments?saved="+encodeURIComponent(saved.id)+"#moment-"+encodeURIComponent(saved.id),
      relatedMoment:saved.relatedMoment,message,planOffer};
  }
  return null;
}

import { selectPortrait } from "./portrait-selection";
import { sourceObservations } from "./source-observations";
import { relationshipVoice } from "./relationship-wording";
import { datedPlanWording, planFollowUp } from "./conversation-plans";
import type { RelationshipRecord, RelationshipSource } from "./relationship-record";
import { promiseActor } from "./commitment-evidence";
import { isConditionalIntention, isRoutineCourtesy } from "./contact-normalization";
import { validPastDate } from "./connection-journey";
import { conversationTakeaways } from "./conversation-takeaways";
import { relationshipInteractionHistory, relationshipMemory } from "./relationship-overview";
import type { AnswerEvidence, PersonEntryAnswer } from "./relationship-entry";
import { homeInteractionDate } from "./home-date";
import { integrationTerm } from "./dialogue-intents";
import type { CaptureEvent } from "./capture";

export function localAnswer(message: string, evidence: AnswerEvidence[] = []): PersonEntryAnswer {
  return {state:"answer",message,evidence,offline:false,retainInput:false};
}

export type PreparationParagraph={text:string;evidence:AnswerEvidence[];meetingWhen?:string};
const sentence=(value:string)=>value.replace(/[.!?]+$/,"")+".";
const lowerFirst=(value:string)=>value.charAt(0).toLowerCase()+value.slice(1);
const administrative=/\b(?:address|signature|scheduling|calendar invite|availability|email address|phone number|fulfillment|appointment time)\b/i;
function topicNarrative(topic:string,state:string) {
  const subject=topic.replace(/^the /i,"");
  if (/^Might open (.+)/i.test(state)) return "You talked about "+topic+", which might open "+state.replace(/^Might open /i,"")+".";
  if (/^On hold /i.test(state)) return "You talked about "+topic+", which was "+lowerFirst(state).replace(/[.!]$/,"")+".";
  if (/^Might /i.test(state)) return "You talked about "+topic+" and whether to "+state.slice(6).replace(/[.!]$/,"")+".";
  return "You talked about "+subject+". "+sentence(datedPlanWording(state));
}
export function prepareConversation(person: RelationshipRecord, captures: CaptureEvent[], today: string, context:PreparationParagraph[] = []) {
  const wording=relationshipVoice(person), paragraphs:PreparationParagraph[]=[];
  const name=person.personLabel, first=name.split(/\s/)[0];
  const sources=new Map(person.sources.map(s=>[s.id,s]));
  const support=(s:RelationshipSource,id:string,label:string,value:string,claimId?:string):AnswerEvidence=>({
    id,label,value,claimId,relationshipId:person.id,observedAt:s.observedAt,sources:[{id:s.id,source:s.source,label:s.label,observedAt:s.observedAt}]});
  const add=(text:string,evidence:AnswerEvidence[])=>paragraphs.push({text,evidence});
  const usable=(s:RelationshipSource|undefined):s is RelationshipSource=>!!s && !s.speakerAttribution && !s.uncertainInteractionDate && validPastDate(s.observedAt,today);
  const observations=relationshipMemory(person,today);
  const portrait=selectPortrait(observations);
  const shared=portrait.find(g=>g.label==="Shared history")?.items.find(i=>usable(sources.get(i.sourceId??"")));
  if(shared){
    const source=sources.get(shared.sourceId!)!, value=wording(shared.value);
    add(/^Met /i.test(value) ? "You and "+first+" met "+value.slice(4).replace(/^recording /,"while recording ").replace(/[.!]$/,"")+"." : sentence(value),
      [support(source,shared.id,"Shared history",shared.value,shared.id)]);
  }

  const history=relationshipInteractionHistory(person,captures,[],today);
  const encounter=history.find(row=>{
    if(!row.countsAsContact) return false;
    if(row.captureId) {
      const c=captures.find(c=>c.id===row.captureId);
      return c?.status==="interpreted" && !!c.summary && !administrative.test(c.summary) && c.people.length>0 &&
        c.people.every(p=>p.relationshipId===person.id && p.resolution!=="needs-review");
    }
    const source=sources.get(row.sourceId??"");
    if(!usable(source) || source.source==="gmail" || source.messageExchange) return false;
    return conversationTakeaways(person,source).some(t=>!administrative.test(t.label+" "+t.value) && !/^(?:Your |.+’s )?promise$|later evidence/i.test(t.label));
  });
  let discussed="",state="";
  if(encounter){
    const s=sources.get(encounter.sourceId??"");
    if(s) {
      const obs=sourceObservations(person,s);
      const thread=[...obs.threads,...obs.topics].find(t=>!administrative.test(t.topic+" "+t.state));
      const detail=conversationTakeaways(person,s).find(i=>i.label==="Shared history" && i.value!==shared?.value);
      if(thread){
        discussed=thread.topic;state=thread.state;
        add("On "+homeInteractionDate(s.observedAt)+(s.assumedMeetingYear?" (year inferred)":"")+", "+lowerFirst(topicNarrative(discussed,state)),[support(s,"last",discussed+" update",state,"id" in thread?"thread:"+thread.id:"thread:"+s.id+":"+obs.topics.indexOf(thread))]);
      } else if(detail || shared?.sourceId!==s.id) {
        const fact=detail??conversationTakeaways(person,s).find(i=>!administrative.test(i.label+" "+i.value) && !/promise|fulfillment/i.test(i.label));
        if(fact) add("In your "+homeInteractionDate(s.observedAt)+" conversation with "+first+", "+(/^(?:you|they|he|she)\b/i.test(fact.value)?lowerFirst(sentence(fact.value)):"you discussed "+fact.label.toLowerCase()+". "+sentence(fact.value)),[support(s,"last","Last recorded contact",fact.value)]);
      }
    } else if(encounter.captureId) add("In your "+homeInteractionDate(encounter.date)+" conversation with "+first+", your note recalls "+wording(encounter.detail).replace(/[.!]$/,"")+".",
      [{id:"last",label:"Last recorded contact",value:encounter.detail,relationshipId:person.id,observedAt:encounter.date,sources:[{source:"capture",label:encounter.label,observedAt:encounter.date,href:"/captures/"+encodeURIComponent(encounter.captureId)}]}]);
  }

  const promises=person.openLoops.flatMap((loop,index)=>{
    const actor=promiseActor(loop.owner,name);
    if(!actor || loop.status==="Unclear" || (!loop.userConfirmed && (isRoutineCourtesy(loop.commitment)||isConditionalIntention(loop.commitment)))) return [];
    const source=loop.sourceIds.map(id=>sources.get(id)).filter(usable).sort((a,b)=>b.observedAt.localeCompare(a.observedAt))[0];
    return source?[{actor,source,text:wording(loop.commitment,actor==="user").replace(/[.!]$/,""),index}]:[];
  });
  for(const actor of ["user","contact"]){
    const open=promises.filter(p=>p.actor===actor).slice(0,3);
    if(!open.length) continue;
    const subject=actor==="user"?"You":first;
    const verbs=open.map(p=>lowerFirst(p.text).replace(/^(?:i will |i['’]ll |to )/i,""));
    const latest=open.map(p=>p.source.observedAt).sort().at(-1)!;
    add(subject+" offered to "+new Intl.ListFormat("en").format(verbs)+". "+(open.length>1?"Those promises are":"That promise is")+" still open."+
      (encounter && latest>encounter.date ? " The latest promise was recorded on "+homeInteractionDate(latest)+"." : ""),
      open.map(p=>support(p.source,"promise:"+p.index,subject+" promised",p.text)));
  }

  const completion=(person.actionableMemoryFeedback??[]).filter(f=>f.disposition==="Done" && f.kind==="open-loop" && f.completionEvidence &&
    (!encounter || f.completionEvidence.observedAt>=encounter.date) && !promises.some(p=>p.source.observedAt>f.completionEvidence!.observedAt) && !promises.some(p=>p.text.toLowerCase()===f.originalText.toLowerCase()))
    .sort((a,b)=>b.completionEvidence!.observedAt.localeCompare(a.completionEvidence!.observedAt))
    .find(f=>{const s=sources.get(f.completionEvidence!.sourceId);return usable(s) && s.observedAt===f.completionEvidence!.observedAt && s.gmailImport;});
  if(completion){
    const source=sources.get(completion.completionEvidence!.sourceId)!;
    const actor=promiseActor(completion.originalContext,name);
    const verb=/^(send|share|submit|book|return|finish|complete|email|schedule) (.+?)[.!]?$/i.exec(completion.originalText);
    const past:Record<string,string>={send:"sent",share:"shared",submit:"submitted",book:"booked",return:"returned",finish:"finished",complete:"completed",email:"emailed",schedule:"scheduled"};
    if(verb && actor===(source.gmailImport!.direction==="sent"?"user":"contact")) add((actor==="user"?"You":first)+" later wrote that "+(actor==="user"?"you":"they")+" "+past[verb[1].toLowerCase()]+" "+verb[2]+".",[support(source,"completed","Follow-through by email",completion.originalText)]);
  }
  for(const part of context) add(part.text,part.evidence);
  const development=observations.filter(row=>row.category==="Thread" && usable(sources.get(row.sourceId??"")) && (row.section==="Looking ahead" || row.section==="Earlier chapters"));
  const selected=development.map(row=>({row,question:planFollowUp(row.label,row.value,sources.get(row.sourceId!)?.assumedMeetingYear?"":row.date,today)})).find(x=>x.question);
  const conversationSource=sources.get(encounter?.sourceId??"");
  const meeting=context.flatMap(part=>part.evidence).find(e=>e.sources.some(s=>s.source==="calendar"));
  const titleTerms=new Set(meeting?.value.toLowerCase().match(/[\p{L}]{4,}/gu)??[]);
  const related=discussed.toLowerCase().match(/[\p{L}]{4,}/gu)?.some(word=>!["with","that","about","after","meeting","conversation","next","your","their","this","workshop","planning"].includes(word) && titleTerms.has(word));
  const newerUpdate=selected && (!conversationSource || selected.row.date>conversationSource.observedAt);
  if(discussed && conversationSource && !newerUpdate && (related || !selected || conversationSource.granola || discussed===selected.row.label)){
    const question=discussed===selected?.row.label ? selected.question : "Where do things stand with "+discussed+"?";
    const topicEvidence=support(conversationSource,"follow-up",discussed+" follow-up",state);
    if(meeting && related) {
      add("When you meet, you could ask "+first+" where things stand with "+discussed+".",[topicEvidence,meeting]);
    } else add(question!,[topicEvidence]);
  } else if(selected){
    const source=sources.get(selected.row.sourceId!)!;
    const reported=newerUpdate && source.messageExchange && /^(?:cancelled|canceled|rescheduled|postponed|returned from|got back from|completed)\s/i.test(selected.row.value)
      ? "In a "+homeInteractionDate(source.observedAt)+" message, "+first+" said they "+lowerFirst(sentence(selected.row.value))+" " : "";
    add(reported+selected.question!,[support(source,"follow-up","Something to ask",selected.row.value)]);
  }
  if(paragraphs.length<6){
    const item=portrait.find(g=>g.label==="Family & life")?.items.find(i=>usable(sources.get(i.sourceId??"")) && !administrative.test(i.value) && i.value.split(" ").length>=4);
    if(item && !paragraphs.some(p=>p.text.includes(item.value))) add("On "+homeInteractionDate(item.date)+", your note recorded that "+wording(item.value)+".",[support(sources.get(item.sourceId!)!,item.id,item.label,item.value)]);
  }
  if(!paragraphs.length) add("I don’t have a specific topic or open promise to bring into your conversation with "+name+" yet.",[]);
  return {...localAnswer(paragraphs.map(p=>p.text).join("\n\n"),paragraphs.flatMap(p=>p.evidence)),paragraphs};
}

export function integrationMatches(people: RelationshipRecord[], today: string, leadersOnly: boolean, limit = 5) {
  const rows: AnswerEvidence[] = [];
  for (const person of people) {
    const examples = person.durableFacts.flatMap(fact => {
      if (fact.category !== "Work" || !/experience|project|integration|acquisition/i.test(fact.label) ||
          !integrationTerm.test(fact.value) || /\b(?:never|did not|didn't|not|wants?|hopes?|plans?|might|would|could|colleague|manager led)\b/i.test(fact.value)) return [];
      // Explicit activity in the person's own work memory. A title, desired
      // role, employer, or interest cannot establish project experience.
      const action = /^(?:(?:formerly|previously) )?(led|managed|directed|supported|assisted(?: with)?|contributed to)\b/i.exec(fact.value.trim());
      if (!action) return [];
      const led = /^(led|managed|directed)$/i.test(action[1]);
      if (leadersOnly && !led) return [];
      const sources = person.sources.filter(s => fact.sourceIds.includes(s.id) && s.observedAt === fact.lastObservedAt &&
        validPastDate(s.observedAt,today) && !s.speakerAttribution && !s.uncertainInteractionDate);
      if (!sources.length) return [];
      return [{led,row:{id:person.id+":"+fact.id,relationshipId:person.id,label:person.personLabel,value:fact.value,
        observedAt:fact.lastObservedAt,status: led ? "Recorded leadership experience" : "Adjacent experience · leadership unconfirmed",
        sources:sources.map(({id,label,source,observedAt})=>({id,label,source,observedAt}))}}];
    });
    const example = examples.sort((a,b)=>Number(b.led)-Number(a.led)||b.row.observedAt.localeCompare(a.row.observedAt))[0];
    if (example) rows.push(example.row);
  }
  const count = rows.length === 1 ? "One person matches" : rows.length + " people match";
  const message = rows.length ? count + (leadersOnly ? " the leadership request." : " that experience.") +
    (rows.length > limit ? " Showing "+limit+" matches." : "") + " Current availability and willingness to help are unknown." :
    "I couldn’t find dated work experience matching that request.";
  return {...localAnswer(message, rows.slice(0,limit)), peopleResult:true};
}

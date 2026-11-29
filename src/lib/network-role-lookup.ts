import type { RelationshipRecord } from "./relationship-record";
import type { AnswerEvidence, PersonEntryAnswer } from "./relationship-entry";
import { professionalRole,professionalRoles,type ProfessionalRole } from "./contact-normalization";
import { relationshipContactFields } from "./relationship-overview";
import { validPastDate } from "./connection-journey";

type Query={role:ProfessionalRole;mode:"latest"|"former"|"ever"}|{message:string};

/** An intentionally small local read-only question path. Do not send a
 * private directory to a model, and never route an unsupported recognized
 * network-role question into capture. */
export function parseNetworkRoleQuery(text:string):Query|null{
  const line=text.trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return null;
  const which=/^(?:which|what)\s+(.+?)\s+(?:do i know|are in my (?:network|contacts|relationships)|are among my contacts|have i met)\??$/i.exec(line);
  const who=/^who\s+(?:(?:in my (?:network|contacts|relationships))|(?:do i know who))\s+(is|are|was|were|has been|have been)\s+(?:(?:a|an|the)\s+)?(.+?)\??$/i.exec(line);
  if(!which&&!who)return null;
  let roleText=(which?.[1]??who?.[2]??"").trim();
  let mode: "latest"|"former"|"ever"=who&&/^(?:was|were|has been|have been)$/i.test(who[1])?"ever":"latest";
  if(/^(?:former|past|previous)\s+/i.test(roleText)){mode="former";roleText=roleText.replace(/^(?:former|past|previous)\s+/i,"");}
  else if(/^current\s+/i.test(roleText)){mode="latest";roleText=roleText.replace(/^current\s+/i,"");}
  roleText=roleText.replace(/^([a-z]{2,6})(?:['’]s|s)$/i,"$1").replace(/\bofficers$/i,"Officer");
  if(/^cro$/i.test(roleText))return {message:"Do you mean Chief Revenue Officer or Chief Risk Officer? Ask using the full title."};
  if(/^cco$/i.test(roleText))return {message:"Do you mean Chief Commercial, Customer, or Compliance Officer? Ask using the full title."};
  if(/^cio$/i.test(roleText))return {message:"Do you mean Chief Information Officer or Chief Investment Officer? Ask using the full title."};
  const role=professionalRole(roleText);
  return role?{role,mode}:{message:"I can currently search saved executive titles, such as CFO or Chief Executive Officer. Broader network questions aren't supported yet."};
}
type Hit={personLabel:string;rank:number;evidence:AnswerEvidence};
const formerLabel=/^(?:former|past|previous|earlier)\s+(?:job\s+)?(?:title|role|position)$/i;

function matchPerson(person:RelationshipRecord,query:Extract<Query,{role:ProfessionalRole}>,today:string):Hit|null{
  const {role,mode}=query;
  const field=relationshipContactFields(person,today).find(item=>item.label==="Title");
  const known=new Map(person.sources.map(source=>[source.id,source]));
  const hits:Hit[]=[];
  const contains=(value:string)=>professionalRoles(value).some(item=>item.code===role.code);
  function add(value:string,day:string,status:string,rank:number,sources:AnswerEvidence["sources"]){
    if(!sources.length||!validPastDate(day,today))return;
    hits.push({personLabel:person.personLabel,rank,evidence:{
      id:"network:"+person.id+":"+rank,label:person.personLabel,relationshipId:person.id,
      value,observedAt:day,status,sources:sources.slice(0,5),
    }});
  }
  if(mode!=="former"&&field){
    for(const item of field.values){
      if(!contains(item.value))continue;
      const primary=field.primary===item;
      const confirmed=primary&&!!field.userConfirmedOn;
      const sources=item.observations.filter(source=>source.attribution==="value"&&validPastDate(source.observedAt,today))
        .map(({label,source,observedAt})=>({label,source,observedAt}));
      add(item.value,item.observedAt,
        confirmed?"User-confirmed title"+(field.newerContradiction?"; newer evidence differs":""):
          primary?"Latest recorded title; not verified current":
          field.primary?"Other or earlier recorded title; not verified current":"Conflicting title evidence; needs confirmation",
        primary?0:2,sources);
    }
  }
  for(const fact of person.durableFacts){
    if(fact.category!=="Work"||!contains(fact.value))continue;
    const isFormer=formerLabel.test(fact.label.trim())||
      (professionalRole(fact.value)?.status==="former"&&/^(?:current |job )?(?:title|role|position)$/i.test(fact.label.trim()));
    if(!isFormer)continue;
    const sources=fact.sourceIds.flatMap(id=>{
      const s=known.get(id);
      return s&&s.observedAt===fact.lastObservedAt&&validPastDate(s.observedAt,today)?
        [{label:s.label,source:s.source,observedAt:s.observedAt}]:[];
    });
    add(role.title,fact.lastObservedAt,"Explicitly recorded former role",1,sources);
  }
  return hits.sort((a,b)=>a.rank-b.rank||b.evidence.observedAt.localeCompare(a.evidence.observedAt))[0]??null;
}

export function answerNetworkRoleQuestion(text:string,people:readonly RelationshipRecord[],today:string):PersonEntryAnswer|null{
  const query=parseNetworkRoleQuery(text);
  if(!query)return null;
  const base={state:"answer" as const,offline:false,retainInput:false};
  if("message" in query)return {...base,message:query.message,evidence:[]};
  const matches=people.flatMap(person=>{const hit=matchPerson(person,query,today);return hit?[hit]:[];})
    .sort((a,b)=>a.rank-b.rank||a.personLabel.localeCompare(b.personLabel));
  const latest=matches.filter(hit=>hit.rank===0).length;
  const former=matches.filter(hit=>hit.rank===1).length;
  const uncertain=matches.filter(hit=>hit.rank===2).length;
  const title=query.role.title;
  const pieces:string[]=[];
  if(latest)pieces.push(latest+" with "+title+" as a confirmed or latest recorded title");
  if(former)pieces.push(former+" explicitly recorded as having held that role previously");
  if(uncertain)pieces.push(uncertain+" with other or conflicting title evidence");
  return {...base,
    message:pieces.length?"I found "+matches.length+" matching saved relationship"+(matches.length===1?"":"s")+": "+new Intl.ListFormat("en",{type:"conjunction"}).format(pieces)+"."
      :"I don't have "+(query.mode==="former"?"an explicitly recorded former ":"a sourced ") +title+" match in your saved relationships.",
    note:"Based on saved, dated title evidence, not a live employment directory. "+(matches.length>50?"Showing the first 50 of "+matches.length+" matching people.":""),
    evidence:matches.slice(0,50).map(hit=>hit.evidence)};
}

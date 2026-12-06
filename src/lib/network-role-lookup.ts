import {matchNetworkRoleQuestion} from "./network-query-intent";
import type { RelationshipRecord } from "./relationship-record";
import type { AnswerEvidence, PersonEntryAnswer } from "./relationship-entry";
import { professionalRole,professionalRoles,type ProfessionalRole } from "./contact-normalization";
import { relationshipContactFields } from "./relationship-overview";
import { validPastDate } from "./connection-journey";

type RecordedTitle={title:string;exactValues:string[]};
type RoleQuery={role:ProfessionalRole|RecordedTitle;mode:"latest"|"former"|"ever"};
type Query=RoleQuery|{message:string};

const titleKey=(value:string)=>value.trim().toLowerCase().replace(/\s+/g," ").replace(/\.$/,"")
  .replace(/^vp\b/,"vice president").replace(/\bco[ -]?founder\b/g,"co-founder");
const formerPrefix=/^(?:former|previously|retired)\s+/i;
function recordedTitleQuery(value:string):RecordedTitle|null{
  const key=titleKey(value);
  if(/^(?:founders?|co-founders?)$/.test(key))
    return {title:key.startsWith("co-")?"Co-founder":"Founder or co-founder",exactValues:key.startsWith("co-")?["co-founder"]:["founder","co-founder"]};
  // A title lookup, not semantic experience classification. Do not turn a
  // geography, employer or general network question into a role prediction.
  if(key.length<=90&&/^[\p{L}\p{M}\d &,'./()-]+$/u.test(key)&&
      /^(?:vice president|director|head of|senior director|senior vice president|executive vice president|engineering manager|product manager|software engineer|recruiter|advisor|partner|managing partner|general counsel)(?:\b|$)/i.test(key))
    return {title:value,exactValues:[key]};
  return null;
}

/** An intentionally small local read-only question path. Do not send a
 * private directory to a model, and never route an unsupported recognized
 * network-role question into capture. */
export function parseNetworkRoleQuery(text:string):Query|null{
  const match=matchNetworkRoleQuestion(text);
  if(!match)return null;
  const {which,who,contracted,any}=match;
  let roleText=(which?.[1]??who?.[2]??contracted?.[1]??any?.[1]??"").trim();
  let mode: "latest"|"former"|"ever"=who&&/^(?:was|were|has been|have been)$/i.test(who[1])?"ever":"latest";
  if(/^(?:former|past|previous)\s+/i.test(roleText)){mode="former";roleText=roleText.replace(/^(?:former|past|previous)\s+/i,"");}
  else if(/^current\s+/i.test(roleText)){mode="latest";roleText=roleText.replace(/^current\s+/i,"");}
  roleText=roleText.replace(/^([a-z]{2,6})(?:['’]s|s)$/i,"$1")
    .replace(/\b(officer|director|president|manager|engineer|recruiter|advisor|partner)s\b/gi,"$1");
  if(/^cro$/i.test(roleText))return {message:"Do you mean Chief Revenue Officer or Chief Risk Officer? Ask using the full title."};
  if(/^cco$/i.test(roleText))return {message:"Do you mean Chief Commercial, Customer, or Compliance Officer? Ask using the full title."};
  if(/^cio$/i.test(roleText))return {message:"Do you mean Chief Information Officer or Chief Investment Officer? Ask using the full title."};
  const role=professionalRole(roleText)??recordedTitleQuery(roleText);
  return role?{role,mode}:{message:"I can search saved job titles, such as CFO, co-founder or VP of Engineering. Broader network questions about expertise or experience are not supported yet."};
}
type Hit={personLabel:string;rank:number;evidence:AnswerEvidence};
const formerLabel=/^(?:former|past|previous|earlier)\s+(?:job\s+)?(?:title|role|position)$/i;

function matchPerson(person:RelationshipRecord,query:RoleQuery,today:string):Hit|null{
  const {role,mode}=query;
  const field=relationshipContactFields(person,today).find(item=>item.label==="Title");
  const known=new Map(person.sources.map(source=>[source.id,source]));
  const hits:Hit[]=[];
  const contains=(value:string)=>{
    if("code" in role)return professionalRoles(value).some(item=>item.code===role.code);
    const key=titleKey(value.replace(formerPrefix,""));
    if(role.exactValues.includes(key))return true;
    // Only the explicit founder facet permits matching a constituent role.
    return role.exactValues.some(t=>t==="founder"||t==="co-founder")&&
      key.split(/\s+(?:and|&|\/)\s+/i).some(part=>role.exactValues.includes(part));
  };
  function add(value:string,day:string,status:string,rank:number,sources:AnswerEvidence["sources"]){
    if(!sources.length||!validPastDate(day,today))return;
    hits.push({personLabel:person.personLabel,rank,evidence:{
      id:"network:"+person.id+":"+rank,label:person.personLabel,relationshipId:person.id,
      value,observedAt:day,status,sources:sources.slice(0,5),
    }});
  }
  if(mode!=="former"&&field){
    for(const item of field.values){
      if(formerPrefix.test(item.value)||!contains(item.value))continue;
      const primary=field.primary===item;
      const confirmed=primary&&!!field.userConfirmedOn;
      const sources=item.observations.filter(source=>source.attribution==="value"&&!known.get(source.id)?.speakerAttribution&&!known.get(source.id)?.uncertainInteractionDate&&validPastDate(source.observedAt,today))
        .map(({id,label,source,observedAt})=>({id,label,source,observedAt}));
      add(item.value,item.observedAt,
        confirmed?"User-confirmed title"+(field.newerContradiction?"; newer evidence differs":""):
          primary?"Latest recorded title; not verified current":
          field.primary?"Other or earlier recorded title; not verified current":"Conflicting title evidence; needs confirmation",
        primary&&!field.newerContradiction?0:2,sources);
    }
  }
  for(const fact of person.durableFacts){
    if(fact.category!=="Work"||!contains(fact.value))continue;
    const isFormer=formerLabel.test(fact.label.trim())||
      ((professionalRole(fact.value)?.status==="former"||formerPrefix.test(fact.value))&&/^(?:current |job )?(?:title|role|position)$/i.test(fact.label.trim()));
    if(!isFormer)continue;
    const sources=fact.sourceIds.flatMap(id=>{
      const s=known.get(id);
      return s&&!s.speakerAttribution&&!s.uncertainInteractionDate&&s.observedAt===fact.lastObservedAt&&validPastDate(s.observedAt,today)?
        [{id:s.id,label:s.label,source:s.source,observedAt:s.observedAt}]:[];
    });
    add("code" in role?role.title:fact.value,fact.lastObservedAt,"Explicitly recorded former role",1,sources);
  }
  return hits.sort((a,b)=>a.rank-b.rank||b.evidence.observedAt.localeCompare(a.evidence.observedAt))[0]??null;
}

/** Shared source-backed matcher; presentation limits belong to the caller. */
export function findNetworkRoleMatches(query:RoleQuery,people:readonly RelationshipRecord[],today:string):Hit[]{
  const matches=people.flatMap(person=>{const hit=matchPerson(person,query,today);return hit?[hit]:[];})
    .sort((a,b)=>a.rank-b.rank||a.personLabel.localeCompare(b.personLabel));
  return matches;
}

export function answerNetworkRoleQuestion(text:string,people:readonly RelationshipRecord[],today:string):PersonEntryAnswer|null{
  const query=parseNetworkRoleQuery(text);
  if(!query)return null;
  const base={state:"answer" as const,offline:false,retainInput:false,peopleResult:true};
  if("message" in query)return {...base,message:query.message,evidence:[]};
  const matches=findNetworkRoleMatches(query,people,today);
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

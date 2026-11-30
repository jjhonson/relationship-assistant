import type {RelationshipRecord} from "./relationship-record";
import type {AnswerEvidence,PersonEntryAnswer} from "./relationship-entry";
import {relationshipContactFields} from "./relationship-overview";
import {validPastDate} from "./connection-journey";

type EmployerQuery={company:string;mode:"latest"|"former"|"ever"};
type Query=EmployerQuery|{message:string};
type Hit={rank:number;evidence:AnswerEvidence};
const formerLabel=/^(?:former|past|previous|earlier)\s+(?:employer|company|workplace)$/i;
const formerPrefix=/^(?:former|previously)\s+/i;
// Exact normalized organization name, with common terminal legal suffixes.
// No partial name, domain, brand/parent-company or corporate identity inference.
function companyKey(value:string){
  return value.trim().toLowerCase().replace(/\s+/g," ")
    .replace(/(?:,\s*|\s+)(?:incorporated|inc\.?|llc\.?|ltd\.?|limited|corp\.?|corporation)$/i,"").trim();
}
export function parseNetworkEmployerQuery(text:string):Query|null{
  const line=text.trim().replace(/\?$/,"").trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return null;
  const direct=/^(?:who\s+do i know|who\s+in my (?:network|contacts|relationships)|which\s+(?:people|contacts|relationships)(?:\s+(?:do i know|in my (?:network|contacts|relationships)))?)\s+(?:(?:who|that)\s+)?(works?|worked|used to work|has worked|have worked|is|are|was|were)?\s*(?:at|for)\s+(.+)$/i.exec(line);
  const plain=/^who\s+(works?|worked|used to work|has worked|have worked)\s+(?:at|for)\s+(.+)$/i.exec(line);
  const any=/^do i know\s+(?:anyone|anybody|any people|any contacts)\s+(?:(?:who|that)\s+)?(works?|worked|used to work|has worked|have worked)?\s*(?:at|for)\s+(.+)$/i.exec(line);
  const match=direct??plain??any;
  if(!match)return null;
  const verb=(match[1]??"").toLowerCase();
  let company=match[2].trim();
  if((company.startsWith('"')&&company.endsWith('"'))||(company.startsWith("“")&&company.endsWith("”")))company=company.slice(1,-1).trim();
  if(!company||company.length>100||!companyKey(company)||!/^[\p{L}\p{M}\d][\p{L}\p{M}\d &.,'’()+/-]*$/u.test(company))
    return {message:"Which company should I search for? I can look up recorded employer names."};
  const mode=/^(?:worked|used to work|was|were)$/.test(verb)?"former":/^(?:has worked|have worked)$/.test(verb)?"ever":"latest";
  return {company,mode};
}
function matchPerson(person:RelationshipRecord,query:EmployerQuery,today:string):Hit|null{
  const field=relationshipContactFields(person,today).find(f=>f.label==="Company");
  const key=companyKey(query.company);
  const matches=(value:string)=>companyKey(value.replace(formerPrefix,""))===key;
  const hits:Hit[]=[];
  const add=(value:string,observedAt:string,status:string,rank:number,sources:AnswerEvidence["sources"])=>{
    if(!sources.length||!validPastDate(observedAt,today))return;
    hits.push({rank,evidence:{id:"network-employer:"+person.id+":"+rank,label:person.personLabel,
      relationshipId:person.id,value,observedAt,status,sources:sources.slice(0,5)}});
  };
  if(query.mode!=="former"&&field){
    for(const item of field.values){
      if(formerPrefix.test(item.value)||!matches(item.value))continue;
      const primary=field.primary===item;
      const confirmed=primary&&!!field.userConfirmedOn;
      const sources=item.observations.filter(s=>s.attribution==="value"&&validPastDate(s.observedAt,today))
        .map(({label,source,observedAt})=>({label,source,observedAt}));
      const rank=primary&&!field.newerContradiction?0:2;
      add(item.value,item.observedAt,
        confirmed?"User-confirmed employer"+(field.newerContradiction?"; newer evidence differs":""):
          primary?"Latest recorded employer; not verified current":
          field.primary?"Other or earlier recorded employer; not verified current":"Conflicting employer evidence; needs confirmation",rank,sources);
    }
  }
  const known=new Map(person.sources.map(s=>[s.id,s]));
  for(const fact of person.durableFacts){
    if(fact.category!=="Work"||!matches(fact.value))continue;
    if(!formerLabel.test(fact.label.trim())&&!(formerPrefix.test(fact.value)&&/^(?:current )?(?:employer|company|workplace)$/i.test(fact.label.trim())))continue;
    const sources=fact.sourceIds.flatMap(id=>{
      const s=known.get(id);
      return s&&s.observedAt===fact.lastObservedAt&&validPastDate(s.observedAt,today)
        ?[{label:s.label,source:s.source,observedAt:s.observedAt}]:[];
    });
    add(fact.value.replace(formerPrefix,""),fact.lastObservedAt,"Explicitly recorded former employer",1,sources);
  }
  return hits.sort((a,b)=>a.rank-b.rank||b.evidence.observedAt.localeCompare(a.evidence.observedAt))[0]??null;
}
export function answerNetworkEmployerQuestion(text:string,people:readonly RelationshipRecord[],today:string):PersonEntryAnswer|null{
  const query=parseNetworkEmployerQuery(text);
  if(!query)return null;
  const base={state:"answer" as const,offline:false,retainInput:false};
  if("message" in query)return {...base,message:query.message,evidence:[]};
  const hits=people.flatMap(p=>{const hit=matchPerson(p,query,today);return hit?[hit]:[];})
    .sort((a,b)=>a.rank-b.rank||a.evidence.label.localeCompare(b.evidence.label)||a.evidence.id.localeCompare(b.evidence.id));
  const parts:string[]=[];
  for(const [rank,label] of [[0,"with that company as the latest recorded or confirmed employer"],[1,"explicitly recorded as having worked there before"],[2,"with older or conflicting employer evidence"]] as const){
    const n=hits.filter(h=>h.rank===rank).length;
    if(n)parts.push(n+" "+label);
  }
  return {...base,message:parts.length?"I found "+hits.length+" saved relationship"+(hits.length===1?"":"s")+" matching "+query.company+": "+new Intl.ListFormat("en",{type:"conjunction"}).format(parts)+"."
    :"I don't have "+(query.mode==="former"?"an explicitly recorded former employer":"a saved employer")+" match for "+query.company+".",
    note:"Based on saved, dated employer observations, not a live employment directory."+(hits.length>50?" Showing the first 50 of "+hits.length+" matching people.":""),
    evidence:hits.slice(0,50).map(h=>h.evidence)};
}

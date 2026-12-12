import {factKey} from "./granola/meeting";
import {validPastDate} from "./connection-journey";
import {planFollowUp} from "./conversation-plans";
import {supportsClaim} from "./source-observations";
import type {RelationshipRecord} from "./relationship-record";

export function cadenceStarter(person:RelationshipRecord,today:string) {
  const sources=new Map(person.sources.map(s=>[s.id,s]));
  for (const thread of [...person.activeThreads].sort((a,b)=>b.lastObservedAt.localeCompare(a.lastObservedAt))) {
    if (!validPastDate(thread.lastObservedAt,today) || Date.parse(today)-Date.parse(thread.lastObservedAt)>180*86400000 ||
        person.activeThreads.some(t=>t!==thread && t.topic===thread.topic && t.lastObservedAt>=thread.lastObservedAt)) continue;
    const source=thread.sourceIds.map(id=>sources.get(id)).find(s=>s && !s.speakerAttribution && !s.uncertainInteractionDate &&
      !s.assumedMeetingYear && supportsClaim(thread,s,sources));
    const question=source && planFollowUp(thread.topic,thread.state,source.observedAt,today);
    if (source && question) return {question,source};
  }
  return null;
}

const months="January February March April May June July August September October November December".split(" ");
function birthdayMonthDay(value:string,today:string) {
  if (validPastDate(value,today)) return value.slice(5);
  const match=/^([A-Za-z]+) (\d{1,2})$/.exec(value.trim());
  if (!match) return null;
  const month=months.findIndex(m=>m.toLowerCase()===match[1].toLowerCase())+1;
  const mmdd=String(month).padStart(2,"0")+"-"+match[2].padStart(2,"0");
  return month && validPastDate("2000-"+mmdd,"2000-12-31") ? mmdd : null;
}

export function upcomingBirthday(person:RelationshipRecord,today:string) {
  if (!validPastDate(today,today) || person.personLabelAuthority==="inferred-unverified" ||
      person.disposition!=="Relationship worth managing") return null;
  const facts=person.durableFacts.filter(f=>f.category==="Personal" && /^(?:birthday|date of birth|birth date)$/i.test(f.label));
  const days=new Set(facts.map(f=>birthdayMonthDay(f.value,today)));
  if (days.size!==1 || days.has(null)) return null;
  const sources=new Map(person.sources.map(s=>[s.id,s]));
  const evidence=facts.flatMap(f=>f.sourceIds.map(id=>sources.get(id)).filter(s=>s &&
    validPastDate(s.observedAt,today) && !s.speakerAttribution && !s.uncertainInteractionDate && !s.assumedMeetingYear &&
    supportsClaim(f,s,sources) && (s.pastedObservations || (s.granola?.relationshipId===person.id &&
      s.granola.spans.some(span=>span.factId===f.id && span.claim===factKey(f)) ))));
  const source=evidence.find(s=>s!==undefined);
  if (!source) return null;
  for (let offset=0;offset<=7;offset++) {
    const day=new Date(Date.parse(today)+offset*86400000).toISOString().slice(0,10);
    if (!days.has(day.slice(5))) continue;
    const basisId="birthday:"+day+":"+source.id;
    if (person.dismissedConnectionSubjects?.some(d=>d.scope==="home" && d.description===basisId)) return null;
    return {day,basisId,source};
  }
  return null;
}

import {calendarHomeView,directorySnapshot} from "@/lib/relationship-store";
import {connectedPreview} from "@/lib/connected-plan";
import {discoverySuggestion} from "@/lib/deliberate-discovery";
import {relationshipToday} from "@/lib/relationship-cadence";
import {introductionOptions} from "@/lib/private-introduction";
import {attentionView} from "./home/attention-view";
import AttentionRow from "./home/AttentionRow";
import InterfaceIcon from "./InterfaceIcon";
import {meetingDateParts} from "./home/UpcomingConversation";

export const dynamic="force-dynamic";
export default async function HomePage(){
  const [{people,items},{meetings},snapshot]=await Promise.all([attentionView(),calendarHomeView(),connectedPreview()?directorySnapshot(true):null]);
  const discovery=snapshot && discoverySuggestion(snapshot.recentCaptures,people.map(p=>p.personLabel),"extend",[]);
  const intro=snapshot && new Set(introductionOptions(people,relationshipToday()).filter(o=>
    people.find(p=>p.id===o.personId)?.activeThreads.some(t=>t.topic==="Looking for help" && t.sourceIds.includes(o.sourceId))
  ).map(o=>o.personId)).size===2;
  const icons={"birthday":"cake","cadence":"chat","commitment":"history","role-update":"work","plan-connection":"link"} as const;
  return <section className="ra-home-section" aria-labelledby="opportunities-heading"><h2 className="ra-section-title" id="opportunities-heading">Worth your attention</h2>
    <div className="ra-feed">
      {connectedPreview() && meetings.map(({id,event,personLabel})=>{
        const parts=meetingDateParts(event.start,event.zone);
        return <AttentionRow key={id} href={"/relationships/"+encodeURIComponent(event.personId)+"?prepare=1&meeting="+encodeURIComponent(id)+"#preparation"}
          icon={<time className="ra-date-icon" dateTime={event.start}>{parts.month}<b>{parts.day}</b></time>} title={event.title}
          reason={personLabel+" · "+parts.weekday+" · "+parts.time}/>;
      })}
      {items.map(item=><AttentionRow key={item.token} href={"/home/opportunity/"+encodeURIComponent(item.token)}
        title={item.kind==="birthday" ? item.personLabel+"’s birthday" : item.kind==="cadence" ? "Catch up with "+item.personLabel :
          item.kind==="commitment" ? item.personLabel+" · "+item.topic : item.topic}
        reason={item.kind==="cadence" ? item.topic : item.kind==="birthday" ? item.topic+" · "+item.reason : item.reason} icon={<span className={"ra-activity-icon ra-kind-"+item.kind}><InterfaceIcon name={icons[item.kind]}/></span>}/>)}
      {discovery && <AttentionRow href="/relationships/discovery?from=home" icon={<span className="ra-activity-icon ra-kind-cadence"><InterfaceIcon name="compass"/></span>}
        title={"Get to know "+discovery.name} reason="Someone you mentioned meeting in a recent note."/>}
      {intro && <AttentionRow href="/home/introduction" icon={<span className="ra-activity-icon ra-kind-connection"><InterfaceIcon name="family"/></span>}
        title="Consider a private introduction" reason="Two people mentioned looking for help. Choose the notes to compare."/>}
      {!items.length && !meetings.length && !discovery && !intro && <p className="ra-quiet-state">Nothing worth suggesting yet.</p>}
    </div>
  </section>;
}

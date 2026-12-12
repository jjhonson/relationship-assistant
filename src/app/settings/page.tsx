import Link from "next/link";
import {getDatasetMode} from "../../../scripts/dataset-profile.mjs";
import {connectedPreview} from "@/lib/connected-plan";
import {calendarHomeView,listRelationships} from "@/lib/relationship-store";
import {matchesAttendee} from "@/lib/granola/meeting";
import {relationshipToday} from "@/lib/relationship-cadence";
import CalendarPanel from "../home/CalendarPanel";
import AttentionRow from "../home/AttentionRow";
import InterfaceIcon, {type InterfaceIconName} from "../InterfaceIcon";

export default async function SettingsPage({searchParams}:{searchParams:Promise<{provider?:string}>}){
  const {provider}=await searchParams;
  const personal=getDatasetMode()==="personal";
  const calendar=connectedPreview()?await calendarHomeView():null;
  const grant=calendar?.grant;
  const status=grant?(calendar?.expired?"Coverage expired":grant.coverage==="complete"?"Connected":"Refresh needed"):calendar?"Available for fictional review":"Unavailable";
  const row=(key:string,title:string,reason:string,icon:InterfaceIconName)=><AttentionRow href={"/settings?provider="+key}
    icon={<span className="ra-settings-icon"><InterfaceIcon name={icon}/></span>} title={title} reason={reason}/>;
  if(provider && ["calendar","gmail","granola","account","privacy"].includes(provider)){
    const people=provider==="gmail" && (personal || connectedPreview()) ? (await listRelationships()).filter(p=>personal || matchesAttendee(p,"rowan@example.test",relationshipToday())) : [];
    return <div className="ra-task-page"><Link className="ra-back" href="/settings">‹ Settings</Link>
      <h1 className="ra-display">{{calendar:"Calendar",gmail:"Gmail",granola:"Granola",account:"Account",privacy:"Privacy & data"}[provider]}</h1>
      {provider==="account" && <p>{personal?"Personal alpha · Single owner, private runtime.":"Fictional development · Invented relationships for rehearsal."}</p>}
      {provider==="calendar" && <><p>{status}{grant && " · "+grant.account}</p>
        {calendar && <CalendarPanel grant={grant && {id:grant.id,revision:grant.revision,account:grant.account,refreshedAt:grant.refreshedAt,coverage:grant.coverage} || null} expired={calendar.expired}/>}</>}
      {provider==="gmail" && <><p>Choose whose correspondence to review. You select the account, messages and access scope before importing.</p>
        {people.length ? <div className="ra-feed">{people.map(p=><AttentionRow key={p.id} href={"/relationships/"+encodeURIComponent(p.id)+"/gmail"} title={p.personLabel} reason="Review selected correspondence" icon={<InterfaceIcon name="mail"/>}/>)}</div> : <p>No eligible person in this workspace.</p>}</>}
      {provider==="granola" && <><p>Review the available account and choose one meeting before reading its content.</p><Link className="ra-action-link" prefetch={false} href="/home/granola">Check Granola availability</Link></>}
      {provider==="privacy" && <p>Your authored notes keep their wording. Imported conversations keep selected observations and sources. Disconnecting the fictional calendar removes its plans. Saved correspondence and meeting observations have separate removal controls. Earlier recovery snapshots can contain previously saved material.</p>}
    </div>;
  }
  return <div className="ra-task-page ra-settings-index"><h1 className="ra-display">Settings</h1>
    <h2>Account</h2><div className="ra-feed">{row("account",personal?"Personal workspace":"Fictional workspace","Single owner","user")}</div>
    <h2>Connections</h2><div className="ra-feed">{row("calendar","Calendar",status,"calendar")}
      {row("gmail","Gmail","Selected correspondence · person and account review","mail")}
      {row("granola","Granola","Selected conversations · check access","chat")}</div>
    <h2>Privacy &amp; data</h2><div className="ra-feed">{row("privacy","Your data","Memory, removal and recovery","layers")}</div></div>;
}

import Link from "next/link";
import {notFound} from "next/navigation";
import {connectedPreview} from "@/lib/connected-plan";
import {directorySnapshot} from "@/lib/relationship-store";
import {discoverySuggestion,type DiscoveryGoal} from "@/lib/deliberate-discovery";
import DiscoveryReview from "../DiscoveryReview";
export default async function DiscoveryPage({searchParams}:{searchParams:Promise<{from?:string}>}){
  if(!connectedPreview())notFound();
  const {relationships,recentCaptures}=await directorySnapshot(true);
  const discover=(goal:DiscoveryGoal)=>discoverySuggestion(recentCaptures,relationships.map(p=>p.personLabel),goal,[]);
  const home=(await searchParams).from==="home";
  return <div className="ra-task-page"><Link className="ra-back" href={home?"/":"/relationships"}>‹ {home?"Home":"People"}</Link>
    <DiscoveryReview suggestions={{extend:discover("extend"),develop:discover("develop"),rekindle:discover("rekindle")}}/></div>;
}

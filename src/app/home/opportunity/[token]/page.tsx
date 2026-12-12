import Link from "next/link";
import HomeAttentionSection from "../../HomeAttentionActions";
import {attentionView} from "../../attention-view";

export default async function OpportunityPage({params}:{params:Promise<{token:string}>}){
  const {token}=await params;
  const {items}=await attentionView();
  const item=items.find(i=>i.token===token);
  return <div className="ra-task-page"><Link href="/" className="ra-back">‹ Home</Link>
    <HomeAttentionSection items={item?[item]:[]} showQuiet={false}/>
    {!item && <p role="status">This suggestion is no longer on Home.</p>}
  </div>;
}

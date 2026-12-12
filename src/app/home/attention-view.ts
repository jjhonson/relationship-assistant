import {homeAttention} from "@/lib/relationship-store";
import {homeAttentionReason,homeAttentionSources} from "@/lib/attention-evidence";
import {homeOpportunityToken} from "@/lib/home-opportunity-feedback";

export async function attentionView(){
  const {people,opportunities}=await homeAttention(process.env.RELATIONSHIP_USER_LABEL ?? "Jason",true);
  const byId=new Map(people.map(person=>[person.id,person]));
  return {people,items:opportunities.flatMap(item=>{
    const person=byId.get(item.relationshipId);
    if(!person)return [];
    return [{personId:person.id,personLabel:item.personLabel,token:homeOpportunityToken(person,item),kind:item.kind,
      people:item.people,topic:item.topic,reason:homeAttentionReason(item),sources:homeAttentionSources(item)}];
  })};
}

import {rankConnectionGroup, connectionPerson} from "./connection-group";
import { connectionDigest, interpretTrigger, localJudgment, resolveJudgment, retrieveConnections, type Candidate, type Judgment, type JudgmentPerson } from "./connection-judgment";
import type { PersonalMoment } from "./personal-moment";
import type { HomeOpportunity } from "./home-view";
import { validPastDate } from "./connection-journey";
import { captureLocalDay } from "./capture-calendar";

export function connectedPreview(env = process.env) {
  return env.NODE_ENV === "development" && env.RA_DATASET_MODE === "fictional" &&
    env.RA_STORAGE_BACKEND === "json" && env.RA_RELEASE_PREVIEW === "fictional" &&
    env.RA_CONNECTED_CONTEXT_FIXTURE === "yes";
}
export function requireConnectedPreview() {
  if (!connectedPreview()) throw Error("Available only in the isolated connected-context rehearsal.");
}
export type PlanDecision = "not-relevant" | "incorrect" | "later" | "acted";
export type HomePlan = {
  day: string;
  feedback?: { basis: string; decision: PlanDecision; day: string };
};
const dayMs = 86_400_000;
export function eligiblePlanDay(day: string, today: string) {
  return validPastDate(today,day) && validPastDate(day,day) && Date.parse(day)-Date.parse(today)<=14*dayMs;
}

type PlanMoment = Pick<PersonalMoment,"id"|"description"|"createdAt"|"homePlan">;

export function selectPlanConnection<T extends PlanMoment>(moments:readonly T[],people:JudgmentPerson[],today:string,
  judge:(rows:Candidate[])=>Judgment=localJudgment, grouped=false):{item:HomeOpportunity|null;work:{people:number;judgments:number}} {
  const work={people:0,judgments:0};
  const quiet={item:null,work};
  const moment=moments.findLast(m=>m.homePlan && eligiblePlanDay(m.homePlan.day,today));
  const trigger=moment && interpretTrigger(moment.description);
  if (!moment?.homePlan || !trigger) return quiet;
  const retrieved=retrieveConnections(trigger,people,today);
  work.people=retrieved.people;
  work.judgments=retrieved.candidates.length;
  if (!work.judgments || retrieved.overflow) return quiet;
  const group=grouped ? rankConnectionGroup(retrieved.candidates) : [];
  const claim=grouped ? group[0] : resolveJudgment(retrieved.candidates,judge(retrieved.candidates));
  if (!claim) return quiet;
  const basis=connectionDigest([moment.id,moment.description,moment.homePlan.day,...(group.length ? group.map(c=>c.ref) : [claim.ref])]);
  const previous=connectionDigest([moment.description,moment.homePlan.day,claim.personId,claim.value]);
  const feedback=moment.homePlan.feedback;
  if (feedback && (feedback.basis===basis || group.length<=1 && feedback.basis===previous) && (feedback.decision!=="later" ||
      Date.parse(today)-Date.parse(feedback.day)<3*dayMs)) return quiet;
  const place=trigger.destination?.replace(/\b\p{L}/gu,ch=>ch.toUpperCase());
  const teaching=claim.overlap.includes("instruction") && claim.overlap.includes("listening");
  const topic=place ? "Ask about getting around "+place : teaching ? "A listening exercise for your workshop" : "Ask "+claim.personLabel+" about "+claim.overlap.filter(x=>x!=="instruction").slice(0,3).join(" ");
  const context=place && /^map(?:s|ped)\b/i.test(claim.value) && /\bstep-free\b/i.test(claim.value) && /\btram\b/i.test(claim.value)
    ? "Their work mapping step-free tram routes could help you plan your visit."
    : claim.personLabel+" "+claim.value.charAt(0).toLowerCase()+claim.value.slice(1).replace(/[.!]$/,"")+". For your "+(place?"visit":"upcoming plan")+", ask what worked and what they would change.";
  return {work,item:{kind:"plan-connection",id:moment.id,relationshipId:claim.personId,personLabel:claim.personLabel,basisId:basis,
    observedAt:claim.day,topic:group.length>1 ? "People for your upcoming plan" : topic,
    context:group.length>1 ? moment.description : context,...(group.length ? {people:group.map(connectionPerson)} : {}),evidence:[
      {id:moment.id,label:moment.description+" · planned "+moment.homePlan.day,observedAt:captureLocalDay(moment.createdAt),href:"/moments#moment-"+encodeURIComponent(moment.id)},
      {id:claim.sourceId,label:claim.sourceLabel+" · "+claim.value,observedAt:claim.day,href:"/relationships/"+encodeURIComponent(claim.personId)+
        "?evidence="+encodeURIComponent(claim.sourceId)+"&claim="+encodeURIComponent("fact:"+claim.factId)+"#saved-evidence"}]}};
}

export function selectHomePlanConnections(moments:PlanMoment[],people:JudgmentPerson[],today:string) {
  return selectPlanConnection(moments,people,today,localJudgment,true);
}

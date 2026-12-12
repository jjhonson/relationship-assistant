import {localJudgment,resolveJudgment,type Candidate} from "./connection-judgment";

export type ConnectionPerson = {id:string; label:string; value:string; day:string; href:string};
export function rankConnectionGroup(rows:Candidate[]) {
  const distinct = Array.from(Map.groupBy(rows,row=>row.personId).values()).flatMap(claims=>{
    const claim=resolveJudgment(claims,localJudgment(claims));
    return claim ? [claim] : [];
  });
  // Identical descriptions of different people are insufficient to distinguish
  // their contributions. Do not use record order to break identity uncertainty.
  return distinct.filter(claim=>!distinct.some(other=>other.personId!==claim.personId &&
    other.value.toLowerCase()===claim.value.toLowerCase())).sort((a,b)=>b.score-a.score ||
      b.day.localeCompare(a.day) || a.personLabel.localeCompare(b.personLabel)).slice(0,4);
}

export function connectionPerson(claim:Candidate):ConnectionPerson {
  return {id:claim.personId,label:claim.personLabel,value:claim.value,day:claim.day,
    href:"/relationships/"+encodeURIComponent(claim.personId)+"?evidence="+encodeURIComponent(claim.sourceId)+
      "&claim="+encodeURIComponent("fact:"+claim.factId)+"#saved-evidence"};
}

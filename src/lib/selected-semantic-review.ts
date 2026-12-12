import {requireConnectedPreview} from "./connected-plan";
import {connectionDigest,interpretTrigger,selectedConnectionClaim,type JudgmentPerson} from "./connection-judgment";

type Scope = {request:string;today:string;selected:{person:JudgmentPerson;sourceId:string;factId:string}[]};
type Row = {alias:string;observation:string;day:string};
type Stage = (request:string,rows:readonly Row[])=>Promise<unknown>;
function projection({request,today,selected}:Scope) {
  const trigger=interpretTrigger(request);
  if (!trigger || !selected.length || selected.length>5) return null;
  const labels=new Map<string,string>();
  for (const {person} of selected) {
    const name=person.personLabel.normalize("NFKC").trim().toLowerCase();
    if (labels.has(name) && labels.get(name)!==person.id) return null;
    labels.set(name,person.id);
  }
  const claims=selected.flatMap(({person,sourceId,factId})=>selectedConnectionClaim(trigger,person,today,sourceId,factId) ?? []);
  if (!claims.length || new Set(claims.map(c=>c.ref)).size!==claims.length) return null;
  const rows=claims.map((c,i)=>({alias:"c"+i,observation:c.value,day:c.day}));
  return {request,claims,rows,basis:connectionDigest([request,today,claims.map(c=>[c.ref,c.personLabel])])};
}
function selection(value:unknown,rows:Row[],limit:number) {
  if (!Array.isArray(value) || value.length>limit || new Set(value).size!==value.length) return null;
  const selected:Row[]=[];
  for (const alias of value) {
    const row=rows.find(r=>r.alias===alias);
    if (!row) return null;
    selected.push(row);
  }
  return selected;
}

/** A one-use mock transport. No HTTP implementation, credentials or
 * background invocation. A changed selection invalidates both stages. */
export function offerSelectedSemanticReview(read:()=>Scope) {
  requireConnectedPreview();
  const offer=projection(read());
  if (!offer) return null;
  let used=false;
  return {basis:offer.basis,async review(basis:string,retrieve:Stage,judge:Stage) {
    const current=()=>{requireConnectedPreview();return projection(read())?.basis===basis;};
    if (used || basis!==offer.basis || !current()) return null;
    used=true;
    const recalled=selection(await retrieve(offer.request,structuredClone(offer.rows)),offer.rows,5);
    if (!recalled || !current()) return null;
    const ranked=recalled.length ? selection(await judge(offer.request,structuredClone(recalled)),recalled,4) : [];
    if (!ranked || !current()) return null;
    return {retrieved:recalled.map(r=>r.alias),selected:ranked.map(r=>offer.claims[offer.rows.indexOf(r)].ref)};
  }};
}

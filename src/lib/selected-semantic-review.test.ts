import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {evaluationCases} from "../../fixtures/personal-evaluation-cases";
import {experiencedPerson} from "../../fixtures/connected-context";
import {offerSelectedSemanticReview} from "./selected-semantic-review";

const today="2026-12-09";
function selected(value:string,day:string) {
  const person=experiencedPerson("Ember Vale",value,new Date(day+"T12:00:00Z"));
  return {person,sourceId:person.sources.at(-1)!.id,factId:person.durableFacts[0].id};
}
beforeEach(()=>{
  for(const [k,v] of Object.entries({NODE_ENV:"development",RA_DATASET_MODE:"fictional",RA_STORAGE_BACKEND:"json",RA_RELEASE_PREVIEW:"fictional",RA_CONNECTED_CONTEXT_FIXTURE:"yes"}))vi.stubEnv(k,v);
});
afterEach(()=>vi.unstubAllEnvs());
it("measures bounded recall separately from scripted judgment on the independently labeled cases",async()=>{
  const retrieved:string[]=[], accepted:string[]=[];
  for (const [request,value,day] of evaluationCases) {
    const entry=selected(value,day);
    const offer=offerSelectedSemanticReview(()=>({request,today,selected:[entry]}));
    if (!offer) continue;
    // The stub returns plausible aliases, including one recalled near-match
    // and an intentional retrieval miss. This measures the contract, not AI quality.
    const result=await offer.review(offer.basis,async(_,rows)=>{
      expect(Object.keys(rows[0]).sort()).toEqual(["alias","day","observation"]);
      return request.includes("dry stone") ? [] : ["c0"];
    },async()=>value.includes("stock exchange") ? [] : ["c0"]);
    if (result?.retrieved.length) retrieved.push(request);
    if (result?.selected.length) accepted.push(request);

  }
  expect(retrieved).toHaveLength(6);
  expect(accepted).toHaveLength(5);
  expect(accepted).toEqual(evaluationCases.filter(([r,,,useful])=>useful && !r.includes("dry stone")).map(([r])=>r));
});
it("rejects invented aliases, changed evidence and ambiguous identities",async()=>{
  const entry=selected("Repaired bicycle tires for a touring expedition","2026-12-01");
  const scope={request:"I want to fix a flat on my pushbike",today,selected:[entry]};
  const offer=()=>offerSelectedSemanticReview(()=>scope)!;
  const a=offer();
  expect(await a.review(a.basis,async()=>["c0"],async()=>["c3"])).toBeNull();
  const b=offer();
  expect(await b.review(b.basis,async()=>["c0"],async()=>{entry.person.sources=[];return ["c0"];})).toBeNull();
  const other=selected("Repaired bicycle wheels in a cooperative","2026-12-02");
  expect(offerSelectedSemanticReview(()=>({...scope,selected:[entry,other]}))).toBeNull();
});

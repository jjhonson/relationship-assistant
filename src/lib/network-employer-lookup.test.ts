import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord,type RelationshipRecord} from "./relationship-record";
import {applyContactAssertion} from "./contact-assertions";
import {answerNetworkEmployerQuestion,parseNetworkEmployerQuery} from "./network-employer-lookup";
import {answerNetworkQuestion} from "./network-lookup";
const today="2026-11-30",day="2026-11-10";
function fixture(name:string,value:string,label="Company"){
  const p=createManualRelationshipRecord(name);
  add(p,value,label);
  return p;
}
function add(p:RelationshipRecord,value:string,label="Company",observedAt=day){
  const id="pasted:fixture-"+p.sources.length;
  p.sources.push({id,source:"manual",label:"Invented meeting",observedAt});
  p.durableFacts.push({id:"fact:"+id,category:"Work",label,value,sourceIds:[id],firstObservedAt:observedAt,lastObservedAt:observedAt});
}
describe("local employer questions",()=>{
  it("matches only attributed recorded employers and distinguishes historical and conflicting evidence",()=>{
    const a=fixture("Fictional Avery","Example Labs, Inc.");
    const b=fixture("Fictional Blake","Example Labs","Former employer");
    const c=fixture("Fictional Casey","Example Labs");add(c,"Other Works");
    const d=fixture("Fictional Drew","Example Labs Research");
    const e=fixture("Fictional Ellis","Example Labs");e.durableFacts[0].sourceIds=["missing"];
    const f=fixture("Fictional Ford","Example Labs","Project");
    const people=[a,b,c,d,e,f],before=JSON.stringify(people);
    for(const text of ["Who do I know at Example Labs?","Who do I know that works at Example Labs?","Who in my network works for Example Labs?","Do I know anyone at Example Labs?","Who works at Example Labs?"]){
      const result=answerNetworkEmployerQuestion(text,people,today)!;
      expect(result.evidence.map(x=>x.label)).toEqual(["Fictional Avery","Fictional Blake","Fictional Casey"]);
      expect(result.evidence.map(x=>x.status)).toEqual(["Latest recorded employer; not verified current","Explicitly recorded former employer","Conflicting employer evidence; needs confirmation"]);
    }
    expect(answerNetworkEmployerQuestion("Who do I know who used to work at Example Labs?",people,today)?.evidence.map(x=>x.label)).toEqual(["Fictional Blake"]);
    expect(JSON.stringify(people)).toBe(before);
  });
  it("honors user confirmation without silently calling other observations former employment",()=>{
    const p=fixture("Fictional Rowan","Example Labs");
    const corrected=applyContactAssertion(p,"Company: Sample Works","aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",new Date("2026-11-28T17:00:00Z")).record;
    expect(answerNetworkEmployerQuestion("Who do I know at Sample Works?",[corrected],today)?.evidence[0].status).toContain("User-confirmed");
    expect(answerNetworkEmployerQuestion("Who do I know at Example Labs?",[corrected],today)?.evidence[0].status).toContain("Other or earlier");
    expect(answerNetworkEmployerQuestion("Who do I know who worked at Example Labs?",[corrected],today)?.evidence).toEqual([]);
  });
  it("does not route ordinary notes or unrecognized questions to writes through this lookup",()=>{
    expect(parseNetworkEmployerQuery("I met someone who works at Example Labs.")).toBeNull();
    expect(answerNetworkQuestion("I met a CFO yesterday.",[],today)).toBeNull();
    expect(answerNetworkQuestion("Who do I know who lives near Boston?",[],today)).toMatchObject({state:"answer",evidence:[],message:expect.stringContaining("Nothing was saved")});
    expect(answerNetworkQuestion("Who do I know at Example Labs?",[],today)?.message).toContain("don't have");
  });
});

import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord} from "./relationship-record";
import {applyContactAssertion} from "./contact-assertions";
import {answerNetworkRoleQuestion,parseNetworkRoleQuery} from "./network-role-lookup";
const today="2026-11-29";
function fixture(name:string,title:string,label="Title",day="2026-11-20"){
  const p=createManualRelationshipRecord(name);
  p.sources.push({id:"pasted:"+name,source:"manual",label:"Fictional meeting",observedAt:day});
  p.durableFacts.push({id:"title:"+name,category:"Work",label,value:title,sourceIds:["pasted:"+name],firstObservedAt:day,lastObservedAt:day});
  return p;
}
describe("read-only saved-network role lookup",()=>{
  it("matches equivalent and compound titles while distinguishing former and conflicting evidence",()=>{
    const first=fixture("Fictional Alex","CFO"),second=fixture("Fictional Morgan","Chief Financial Officer (CFO)"),
      compound=fixture("Fictional Parker","CFO & COO"),past=fixture("Fictional Blake","CFO","Former role"),
      uncertain=fixture("Fictional Riley","CFO");
    uncertain.durableFacts.push({...uncertain.durableFacts[0],id:"other-title",value:"VP Finance"});
    const noMatch=fixture("Fictional Casey","VP Finance");
    const unsupported=fixture("Fictional Jordan","CFO");
    unsupported.durableFacts[0].sourceIds=["missing"];
    const people=[first,second,compound,past,uncertain,noMatch,unsupported];
    const before=JSON.stringify(people);
    const result=answerNetworkRoleQuestion("Which CFO's do I know?",people,today)!;
    expect(result.evidence.map(item=>item.label)).toEqual(["Fictional Alex","Fictional Morgan","Fictional Parker","Fictional Blake","Fictional Riley"]);
    expect(result.evidence.find(item=>item.label==="Fictional Blake")?.status).toContain("former");
    expect(result.evidence.find(item=>item.label==="Fictional Riley")?.status).toContain("Conflicting");
    expect(answerNetworkRoleQuestion("Which former CFOs do I know?",people,today)?.evidence.map(item=>item.label)).toEqual(["Fictional Blake"]);
    expect(JSON.stringify(people)).toBe(before);
  });
  it("honors an explicit correction and does not label earlier evidence as confirmed former",()=>{
    const p=fixture("Fictional Rowan","CFO");
    const corrected=applyContactAssertion(p,"Title: CEO","aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",new Date("2026-11-28T17:00:00Z")).record;
    expect(answerNetworkRoleQuestion("Which CEOs do I know?",[corrected],today)?.evidence[0].status).toContain("User-confirmed");
    expect(answerNetworkRoleQuestion("Which CFOs do I know?",[corrected],today)?.evidence[0].status).toContain("Other or earlier");
    expect(answerNetworkRoleQuestion("Which former CFOs do I know?",[corrected],today)?.evidence).toEqual([]);
  });
  it("asks about ambiguous acronyms and does not interpret notes as searches",()=>{
    expect(parseNetworkRoleQuery("Which CROs do I know?")).toMatchObject({message:expect.stringContaining("Chief Revenue Officer")});
    expect(parseNetworkRoleQuery("I met a CFO yesterday.")).toBeNull();
    expect(answerNetworkRoleQuestion("Which CFOs do I know?",[],today)?.message).toContain("don't have");
  });
});

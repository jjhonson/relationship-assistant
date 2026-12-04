import {describe,expect,it} from "vitest";
import {createManualRelationshipRecord,mergeInteractionIntoRelationship,type InteractionExtraction} from "./relationship-record";
import {applyContactAssertion,parseContactAssertion,parseContactAssertions,priorContactAssertionReceipt,contactAssertionsOfSource} from "./contact-assertions";
import {relationshipContactFields,relationshipInteractionHistory} from "./relationship-overview";
import {personAnswerEvidence,summarizeEvidenceAnswer} from "./relationship-entry";

const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",nextId="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const now=new Date("2026-11-29T17:00:00Z");
function fixture(){
  const p=createManualRelationshipRecord("Fictional contact");
  p.lastInteractionAt="2026-10-01";
  p.sources.push({id:"pasted:old",source:"manual",label:"Fictional meeting",observedAt:"2026-10-01"},
    {id:"profile:fixture",source:"capture",label:"Fictional profile",observedAt:"2026-10-01"});
  p.durableFacts.push(
    {id:"title-a",label:"Title",category:"Work",value:"VP Finance",sourceIds:["pasted:old"],firstObservedAt:"2026-10-01",lastObservedAt:"2026-10-01"},
    {id:"title-b",label:"Role",category:"Work",value:"CFO",sourceIds:["profile:fixture"],firstObservedAt:"2026-10-01",lastObservedAt:"2026-10-01"});
  return p;
}
describe("explicit selected-person field confirmation",()=>{
  it("recognizes concise assignments and refuses mixed, uncertain or historical values",()=>{
    for(const text of ["Title: CFO","Actually, his title is Chief Financial Officer.","Correct her job title to Chief Financial Officer","Set the title to CFO"]){
      expect(parseContactAssertion(text)).toMatchObject({kind:"assertion",field:"Title"});
    }
    expect(parseContactAssertion("Home location: Exampletown, NY")).toMatchObject({kind:"assertion",field:"Location",value:"Exampletown, NY"});
    for(const text of ["What is his title?","Title: CFO?","Rowan: Title: CFO\nMe: Great.","I think his title is CFO","Email from Alex:\nTitle: CFO"]){
      expect(parseContactAssertion(text).kind).not.toBe("assertion");
    }
    for(const text of ["Title: CFO or CEO","Title: Former CFO","Title: CFO at Example Labs","Title: CFO and his company is Example Labs","Title: no longer CFO","Title: CFO. He also likes sailing"]){
      expect(parseContactAssertion(text)).toEqual({kind:"invalid"});
    }
  });
  it("resolves a same-day conflict while preserving earlier facts and contact history",()=>{
    const record=fixture(),before=JSON.stringify(record);
    const title=(p:typeof record,day="2026-11-29")=>relationshipContactFields(p,day).find(f=>f.label==="Title")!;
    expect(title(record).primary).toBeNull();
    const saved=applyContactAssertion(record,"His title is CFO",id,now,"America/Denver").record;
    expect(title(saved)).toMatchObject({primary:{value:"Chief Financial Officer"},userConfirmedOn:"2026-11-29",newerContradiction:false});
    expect(title(saved).values.map(item=>item.value)).toContain("VP Finance");
    expect(saved.durableFacts).toEqual(record.durableFacts);
    expect(saved.lastInteractionAt).toBe(record.lastInteractionAt);
    expect(relationshipInteractionHistory(saved,[],[],"2026-11-29")).toEqual(relationshipInteractionHistory(record,[],[],"2026-11-29"));
    expect(JSON.stringify(record)).toBe(before);
    const retried=applyContactAssertion(saved,"His title is CFO",id,now);
    expect(retried.duplicate).toBe(true);expect(retried.record).toEqual(saved);
    expect(priorContactAssertionReceipt([saved],{text:"Title: CEO",submissionId:id,contextRelationshipId:saved.id}).kind).toBe("conflict");
  });
  it("retains the confirmation through later inferred evidence and surfaces a possible change",()=>{
    const record=applyContactAssertion(fixture(),"Title: CFO",id,now).record;
    const extraction:InteractionExtraction={summary:"Fictional new context",relationshipContexts:[],relationshipRoles:[],tags:[],
      durableFacts:[{existingFactId:"",category:"Work",label:"Title",value:"Chief Executive Officer"}],
      activeThreads:[],openLoops:[],stewardshipOpportunities:[],unknowns:[]};
    const later=mergeInteractionIntoRelationship(record,extraction,{id:"pasted:later",source:"manual",label:"New meeting",observedAt:"2026-11-30"});
    const field=relationshipContactFields(later,"2026-12-01").find(f=>f.label==="Title")!;
    expect(field).toMatchObject({primary:{value:"Chief Financial Officer"},newerContradiction:true});
    const evidence=personAnswerEvidence(later,"2026-12-01","What is the title?").filter(item=>item.label==="Title");
    expect(summarizeEvidenceAnswer("What is the title?",evidence).message).toContain("Chief Financial Officer");
    expect(summarizeEvidenceAnswer("What were their former titles?",evidence).message).toContain("Chief Executive Officer");
    const revised=applyContactAssertion(later,"Title: CEO",nextId,new Date("2026-12-01T17:00:00Z")).record;
    expect(relationshipContactFields(revised,"2026-12-01").find(f=>f.label==="Title")?.primary?.value).toBe("Chief Executive Officer");
    expect(revised.sources.filter(source=>source.contactAssertion)).toHaveLength(2);
  });
});


describe("atomic natural-language contact update",()=>{
  const text='The name of Rowan\'s company is "Example Labs"\nHis title is "Co-founder"\nHis LinkedIn page is https://www.linkedin.com/in/fictional-fixture/';
  it("confirms several fields, retains old observations, and never counts as contact",()=>{
    const record=fixture();record.personLabel="Rowan Taylor";
    const before=JSON.stringify(record);
    const saved=applyContactAssertion(record,text,id,now,"America/Denver").record;
    const fields=relationshipContactFields(saved,"2026-11-29");
    expect(fields.find(field=>field.label==="Company")?.primary?.value).toBe("Example Labs");
    expect(fields.find(field=>field.label==="Title")?.primary?.value).toBe("Co-founder");
    expect(fields.find(field=>field.label==="LinkedIn")?.primary?.value).toBe("https://www.linkedin.com/in/fictional-fixture/");
    expect(contactAssertionsOfSource(saved.sources.at(-1)!)).toHaveLength(3);
    expect(saved.durableFacts).toEqual(record.durableFacts);
    expect(saved.lastInteractionAt).toBe(record.lastInteractionAt);
    expect(JSON.stringify(record)).toBe(before);
    expect(applyContactAssertion(saved,text,id,now).duplicate).toBe(true);
    expect(priorContactAssertionReceipt([saved],{text:text.replace("Co-founder","CEO"),submissionId:id,contextRelationshipId:record.id}).kind).toBe("conflict");
  });
  it("rejects wrong-person, partial, contradictory and unsafe URL updates atomically",()=>{
    for(const input of [
      "Company: Example Labs\nTitle: CFO\nTitle: CEO",
      "The name of Avery's company is Example Labs\nTitle: CFO",
      "Company: Example Labs\nWhat is his title?",
      "Title: CFO\nLinkedIn: https://example.invalid/in/fixture",
      "LinkedIn: https://www.linkedin.com@evil.invalid/in/fixture",
      "Title: CFO\nHis title is possibly CEO"
    ])expect(parseContactAssertions(input,"Rowan Taylor")).toEqual({kind:"invalid"});
  });
});


describe("LinkedIn field wording",()=>{
  it("recognizes all supported spaced profile and page labels",()=>{
    const url="https://www.linkedin.com/in/fictional-fixture/";
    for(const label of ["LinkedIn","LinkedIn page","LinkedIn page URL","LinkedIn profile","LinkedIn profile URL","LinkedIn URL"]){
      expect(parseContactAssertion("His "+label+" is "+url,"Rowan Taylor")).toEqual({kind:"assertion",field:"LinkedIn",value:url});
      expect(parseContactAssertion(label+": "+url,"Rowan Taylor")).toEqual({kind:"assertion",field:"LinkedIn",value:url});
    }
  });
});


describe("ordinary company-name wording",()=>{
  it("accepts named/called and quoted company values alongside another field",()=>{
    for(const phrase of [
      'Rowan\'s Company is named "Example Labs"',
      'Rowan’s company is called “Example Labs”',
      'His company name is "Example Labs"',
      'The name of Rowan\'s company is "Example Labs"'
    ]){
      expect(parseContactAssertions(phrase+'\nRowan\'s title is "Co-founder"',"Rowan Taylor")).toEqual({
        kind:"assertions",assertions:[{field:"Company",value:"Example Labs"},{field:"Title",value:"Co-founder"}]
      });
    }
    expect(parseContactAssertion("Company: Named Company","Rowan Taylor")).toEqual({kind:"assertion",field:"Company",value:"Named Company"});
    expect(parseContactAssertion('Avery\'s company is named "Example Labs"',"Rowan Taylor")).toEqual({kind:"invalid"});
  });
});

describe("explicit contact email maintenance",()=>{
  it("saves the title, email and LinkedIn together on the selected record without changing contact history",()=>{
    const record=fixture();
    record.durableFacts.push({id:"prior-email",label:"Email",category:"Personal",value:"older@example.test",sourceIds:["pasted:old"],firstObservedAt:"2026-10-01",lastObservedAt:"2026-10-01"});
    const text="Title is CEO\nEmail is rowan@example.test\nLinkedin is https://www.linkedin.com/in/fictional-fixture/";
    const saved=applyContactAssertion(record,text,id,now,"America/Denver").record;
    const fields=relationshipContactFields(saved,"2026-11-29");
    expect(fields.find(field=>field.label==="Title")?.primary?.value).toBe("Chief Executive Officer");
    expect(fields.find(field=>field.label==="Email")).toMatchObject({primary:{value:"rowan@example.test"},userConfirmedOn:"2026-11-29"});
    expect(fields.find(field=>field.label==="LinkedIn")?.primary?.value).toBe("https://www.linkedin.com/in/fictional-fixture/");
    expect(fields.find(field=>field.label==="Email")?.values.map(item=>item.value)).toContain("older@example.test");
    expect(contactAssertionsOfSource(saved.sources.at(-1)!)).toHaveLength(3);
    expect(saved.durableFacts).toEqual(record.durableFacts);
    expect(saved.identities).toEqual(record.identities);
    expect(saved.lastInteractionAt).toBe(record.lastInteractionAt);
    expect(relationshipInteractionHistory(saved,[],[],"2026-11-29")).toEqual(relationshipInteractionHistory(record,[],[],"2026-11-29"));
    expect(personAnswerEvidence(saved,"2026-11-29","What is the email address?")).toContainEqual(expect.objectContaining({label:"Email",value:"rowan@example.test",status:"User-confirmed value; not externally verified"}));
    expect(applyContactAssertion(saved,text,id,now).duplicate).toBe(true);
    expect(priorContactAssertionReceipt([saved],{text:text.replace("rowan@example.test","other@example.test"),submissionId:id,contextRelationshipId:record.id}).kind).toBe("conflict");
  });
  it("accepts ordinary email labels and rejects malformed, ambiguous or multiple addresses",()=>{
    for(const label of ["Email","Email address","His work email","Their personal email address"]){
      expect(parseContactAssertion(label+" is rowan+work@example.test.")).toEqual({kind:"assertion",field:"Email",value:"rowan+work@example.test"});
    }
    for(const value of ["not recorded","mailto:rowan@example.test","rowan@example.test, other@example.test","rowan@example","Rowan <rowan@example.test>","rowan..smith@example.test","rowan@-example.test","rowan@example..test","maybe rowan@example.test"]){
      expect(parseContactAssertions("Title: CEO\nEmail: "+value)).toEqual({kind:"invalid"});
    }
    expect(parseContactAssertions("Email: rowan@example.test\nEmail: other@example.test")).toEqual({kind:"invalid"});
    expect(parseContactAssertions("Title: CEO\nAvery's email is avery@example.test","Rowan Taylor")).toEqual({kind:"invalid"});
  });
});

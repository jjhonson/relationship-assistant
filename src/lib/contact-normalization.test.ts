import {describe,expect,it} from "vitest";
import {professionalRole,normalizedContactValue,isRoutineCourtesy} from "./contact-normalization";
describe("conservative role and field normalization",()=>{
  it("provides role/function/seniority without inventing current status",()=>{
    expect(professionalRole("CFO")).toMatchObject({code:"CFO",function:"Finance",seniority:"C-suite",status:"unspecified"});
    expect(professionalRole("Former Chief Financial Officer")).toMatchObject({code:"CFO",status:"former"});
    expect(professionalRole("Chief Revenue Officer (CRO)")?.code).toBe("CRO-revenue");
    expect(professionalRole("CRO")).toBeNull();
    expect(professionalRole("Chief Risk Officer")?.code).toBe("CRO-risk");
    expect(professionalRole("CFO and COO")).toBeNull();
    expect(professionalRole("VP Finance")).toBeNull();
    const scoped = "Chief Financial Officer at Copper Studio, Retail division, full-time, Feb 2025–Present";
    expect(normalizedContactValue("Title",scoped).value).toBe(scoped);
    expect(professionalRole(scoped)).toBeNull();
    expect(professionalRole("Chief Financial Officer at Example Corp, full-time, Jan 2018–Dec 2021")).toBeNull();
  });
  it("keeps evidence wording outside the display projection",()=>{
    expect(normalizedContactValue("Title","Chief Financial Officer (CFO).")).toEqual({key:"role:CFO",value:"Chief Financial Officer"});
    expect(normalizedContactValue("Title","Photographer.").value).toBe("Photographer");
    expect(normalizedContactValue("Location","Exampletown.").value).toBe("Exampletown");
    expect(normalizedContactValue("Location","St. Example.").value).toBe("St. Example.");
    expect(normalizedContactValue("Company","Example Inc.").value).toBe("Example Inc.");
    expect(normalizedContactValue("LinkedIn","https://www.linkedin.com/in/example/").value).toBe("https://www.linkedin.com/in/example/");
  });
  it("suppresses routine greetings only, not real promises",()=>{
    expect(isRoutineCourtesy("Pass Alex's hello along to Morgan.")).toBe(true);
    expect(isRoutineCourtesy("Tell Morgan I said hi.")).toBe(true);
    expect(isRoutineCourtesy("Say hello to Morgan and send the contract.")).toBe(false);
    expect(isRoutineCourtesy("Send the article.")).toBe(false);
  });
});


describe("structured professional role projection",()=>{
  it("retains meaningful compound roles and keeps ambiguous acronyms unresolved",async()=>{
    const {professionalRoles}=await import("./contact-normalization");
    expect(professionalRoles("CFO & COO").map(item=>item.code)).toEqual(["CFO","COO"]);
    expect(professionalRoles("CFO & CRO")).toEqual([]);
    expect(professionalRoles("Former CFO & COO")).toEqual([]);
    expect(normalizedContactValue("Title","CFO & COO").key)
      .toBe(normalizedContactValue("Title","Chief Operating Officer and Chief Financial Officer").key);
  });
});

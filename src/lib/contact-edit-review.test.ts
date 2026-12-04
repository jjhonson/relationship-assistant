import {describe,expect,it} from "vitest";
import {mayProposeContactEdit,validateContactEditReview} from "./contact-edit-review";
describe("read-only semantic contact proposals",()=>{
  const text="For the company, use Example Labs; the title should read Co-founder.";
  const updates=[
    {field:"Company",value:"Example Labs",quote:"For the company, use Example Labs"},
    {field:"Title",value:"Co-founder",quote:"the title should read Co-founder"}
  ];
  it("constructs an exact validated confirmation and no write authority",()=>{
    expect(validateContactEditReview(text,"Fictional Rowan",updates)).toEqual({
      state:"contact-review",personLabel:"Fictional Rowan",
      updates:[{field:"Company",value:"Example Labs"},{field:"Title",value:"Co-founder"}],
      confirmationText:"Company: Example Labs\nTitle: Co-founder"
    });
  });
  it("rejects fabricated values, conflicting fields, unsafe URLs, mixed values and missing evidence",()=>{
    for(const proposal of [
      [{...updates[0],value:"Another Labs"}],
      [{...updates[0],quote:"Missing excerpt"}],
      [updates[0],updates[0]],
      [{field:"LinkedIn",value:"https://example.invalid/in/fixture",quote:"LinkedIn is https://example.invalid/in/fixture"}],
      [{...updates[1],value:"Co-founder\nCompany: Different"}],
      [],
    ])expect(validateContactEditReview(text,"Fictional Rowan",proposal)).toBeNull();
    expect(validateContactEditReview("LinkedIn is https://example.invalid/in/fixture","Fictional Rowan",[
      {field:"LinkedIn",value:"https://example.invalid/in/fixture",quote:"LinkedIn is https://example.invalid/in/fixture"}
    ])).toBeNull();
    for(const input of ["Maybe his company is Example Labs","Delete his company","From: Someone\nCompany: Example Labs","> Company: Example Labs"])
      expect(mayProposeContactEdit(input)).toBe(false);
  });
});

describe("email contact proposals",()=>{
  it("requires an explicitly supported email and preserves all recognized direct assignments",()=>{
    const text="Use rowan@example.test as the email address";
    expect(validateContactEditReview(text,"Fictional Rowan",[{field:"Email",value:"rowan@example.test",quote:text}])?.confirmationText).toBe("Email: rowan@example.test");
    const batch="Title: CEO\nEmail: rowan@example.test";
    expect(validateContactEditReview(batch,"Fictional Rowan",[{field:"Title",value:"CEO",quote:"Title: CEO"}])).toBeNull();
    expect(validateContactEditReview("Title: CEO\nEmail: malformed","Fictional Rowan",[{field:"Title",value:"CEO",quote:"Title: CEO"}])).toBeNull();
  });
});

import {describe,expect,it} from "vitest";
import {composerSubmissionAvailable} from "./composer-availability";
import {answerNetworkQuestion} from "./network-lookup";

const offline={captureAvailable:false,questionAvailable:true,networkQuestionAvailable:true,hasContext:false,hasPhoto:false,importedTextFile:false};
describe("Home composer availability",()=>{
  it("enables the same local network queries that the server can answer without a model",()=>{
    for(const text of ["Who do I know at Example Labs?","Which CFOs do I know?","Which founders do I know?",
      "Who do I know at Databricks?","Who works at Example Labs?","Which people at Example Labs?",
      "Who in my network is a VP of Engineering?","Do I know a CFO?","Who do I know who lives near Boston?"]){
      expect(composerSubmissionAvailable({...offline,text}),text).toBe(true);
      expect(answerNetworkQuestion(text,[],"2026-11-30"),text).toMatchObject({state:"answer",retainInput:false});
    }
  });
  it("does not enable offline capture, imported text, attachments or unavailable runtime",()=>{
    const text="Who do I know at Example Labs?";
    expect(composerSubmissionAvailable({...offline,text:""})).toBe(false);
    expect(composerSubmissionAvailable({...offline,text:"I met a CFO yesterday."})).toBe(false);
    expect(composerSubmissionAvailable({...offline,text:text+"\nTranscript: fictional notes"})).toBe(false);
    expect(composerSubmissionAvailable({...offline,text,hasPhoto:true})).toBe(false);
    expect(composerSubmissionAvailable({...offline,text,importedTextFile:true})).toBe(false);
    expect(composerSubmissionAvailable({...offline,text,networkQuestionAvailable:false})).toBe(false);
  });
  it("keeps scoped offline questions and ordinary configured capture available",()=>{
    expect(composerSubmissionAvailable({...offline,text:"What is their dog's name?",hasContext:true})).toBe(true);
    expect(composerSubmissionAvailable({...offline,text:"Memory",captureAvailable:true})).toBe(true);
  });
});

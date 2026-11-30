import {describe,expect,it} from "vitest";
import {captureFailureMessage,readCaptureModelResponse,CaptureModelError} from "./capture-failure";
describe("private model failure diagnostics",()=>{
  it("classifies network, quota, invalid JSON, access and service failures without leaking payloads",async()=>{
    const cases:[()=>Promise<Response>,string][]=[
      [async()=>{throw Error("private transcript");},"network"],
      [async()=>new Response(JSON.stringify({error:{code:"insufficient_quota",message:"private transcript"}}),{status:429}),"quota"],
      [async()=>new Response("private transcript",{status:200}),"invalid"],
      [async()=>new Response("private transcript",{status:401}),"access"],
      [async()=>new Response("private transcript",{status:503}),"service"],
      [async()=>new Response(JSON.stringify({status:"incomplete"}),{status:200}),"incomplete"],
    ];
    for(const [request,reason] of cases)await expect(readCaptureModelResponse(request)).rejects.toMatchObject({name:"CaptureModelError",reason});
    await expect(readCaptureModelResponse(async()=>new Response("private transcript",{status:503}))).rejects.toMatchObject({reason:"service",httpStatus:503,message:"Capture model failure: service (HTTP 503)"});
    expect(captureFailureMessage("extract",new CaptureModelError("quota").reason)).toContain("No save was started");
  });
});

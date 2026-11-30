export type CaptureModelFailure="network"|"quota"|"rate-limit"|"access"|"request"|"service"|"incomplete"|"invalid"|"refusal";
export class CaptureModelError extends Error {
  constructor(readonly reason:CaptureModelFailure,readonly httpStatus?:number){
    super("Capture model failure: "+reason+(httpStatus===undefined?"":" (HTTP "+httpStatus+")"));
    this.name="CaptureModelError";
  }
}
export function captureModelFailure(error:unknown):CaptureModelFailure|undefined{
  return error instanceof CaptureModelError?error.reason:undefined;
}
/** Classify failures without returning or logging provider messages, raw
 * payloads, request IDs, credentials or any conversation content. */
export async function readCaptureModelResponse<T>(request:()=>Promise<Response>):Promise<T>{
  let response:Response;
  try{response=await request();}catch{throw new CaptureModelError("network");}
  if(!response.ok){
    if(response.status===429){
      let code:unknown;
      try{const payload=await response.json();code=payload?.error?.code;}catch{/* Unknown quota/rate limit detail. */}
      throw new CaptureModelError(code==="insufficient_quota"||code==="billing_hard_limit_reached"?"quota":"rate-limit",response.status);
    }
    throw new CaptureModelError(response.status===401||response.status===403?"access":
      response.status>=500?"service":response.status===408?"network":"request",response.status);
  }
  let payload:unknown;
  try{payload=await response.json();}catch{throw new CaptureModelError("invalid");}
  if(!payload||typeof payload!=="object"||Array.isArray(payload))throw new CaptureModelError("invalid");
  const status=(payload as {status?:unknown}).status;
  if(status==="incomplete")throw new CaptureModelError("incomplete");
  if(status==="failed"||status==="cancelled")throw new CaptureModelError("service");
  return payload as T;
}
export type CaptureFailureStage="read"|"interpret"|"validate"|"extract"|"save"|"confirm";
export class CapturePipelineError extends Error {
  constructor(readonly stage:CaptureFailureStage,readonly modelFailure?:CaptureModelFailure) {
    super("Relationship capture failed during "+stage+".");
    this.name="CapturePipelineError";
  }
}
export function captureFailureMessage(stage:CaptureFailureStage,reason?:CaptureModelFailure) {
  if(reason&&(stage==="interpret"||stage==="extract")){
    const detail:Record<CaptureModelFailure,string>={network:"The AI service could not be reached.",quota:"The API reports insufficient credits or quota.", "rate-limit":"The API reported a rate or quota limit.",access:"The AI service rejected the configured access.",request:"The AI service rejected the request.",service:"The AI service could not complete the request.",incomplete:"The AI response was incomplete.",invalid:"The AI response did not match the expected format.",refusal:"The AI service declined this interpretation."};
    return detail[reason]+" No save was started. Your input is still here.";
  }
  switch(stage){
    case "read":return "Saved relationships could not be loaded. Nothing was submitted for analysis. Your input is still here.";
    case "interpret":return "The assistant could not interpret this input. No save was started. Your input is still here; try again.";
    case "validate":return "The person, date or material type could not be validated. No save was started. Review your choices and try again.";
    case "extract":return "The assistant could not extract structured memory from this conversation. No conversation save was started. Your input is still here; try again.";
    case "confirm":return "The conversation was saved but the page could not be refreshed. Check the relationship before retrying.";
    case "save":return "The save could not be confirmed. Your input is still here; check the relationship before retrying.";
  }
}

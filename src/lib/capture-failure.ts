export type CaptureFailureStage="read"|"interpret"|"validate"|"extract"|"save"|"confirm";
export class CapturePipelineError extends Error {
  constructor(readonly stage:CaptureFailureStage) {
    super("Relationship capture failed during "+stage+".");
    this.name="CapturePipelineError";
  }
}
export function captureFailureMessage(stage:CaptureFailureStage) {
  switch(stage){
    case "read":return "Saved relationships could not be loaded. Nothing was submitted for analysis. Your input is still here.";
    case "interpret":return "The assistant could not interpret this input. No save was started. Your input is still here; try again.";
    case "validate":return "The person, date or material type could not be validated. No save was started. Review your choices and try again.";
    case "extract":return "The assistant could not extract structured memory from this conversation. No conversation save was started. Your input is still here; try again.";
    case "confirm":return "The conversation was saved but the page could not be refreshed. Check the relationship before retrying.";
    case "save":return "The save could not be confirmed. Your input is still here; check the relationship before retrying.";
  }
}

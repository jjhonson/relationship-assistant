import {isNetworkQuestion} from "./network-query-intent";

/** The offline composer may submit recognized, local network questions.
 * Photos, imported text files and ordinary memory capture still require the
 * existing capture capability. The server enforces its own runtime guards. */
export function composerSubmissionAvailable(input:{
  text:string;captureAvailable:boolean;questionAvailable:boolean;networkQuestionAvailable:boolean;
  hasContext:boolean;hasPhoto:boolean;importedTextFile:boolean;
}):boolean{
  if(input.captureAvailable)return true;
  if(input.hasPhoto)return false;
  if(input.hasContext)return input.questionAvailable;
  return input.networkQuestionAvailable&&!input.importedTextFile&&isNetworkQuestion(input.text);
}

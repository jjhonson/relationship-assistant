import type {RelationshipRecord} from "./relationship-record";
import type {PersonEntryAnswer} from "./relationship-entry";
import {answerNetworkEmployerQuestion} from "./network-employer-lookup";
import {answerNetworkRoleQuestion} from "./network-role-lookup";

/** Local read-only network queries in Home. Recognized but unsupported
 * questions must not fall through to the memory write pipeline. */
export function answerNetworkQuestion(text:string,people:readonly RelationshipRecord[],today:string):PersonEntryAnswer|null{
  const employer=answerNetworkEmployerQuestion(text,people,today);
  if(employer)return employer;
  const role=answerNetworkRoleQuestion(text,people,today);
  if(role)return role;
  const line=text.trim();
  if(!line||line.length>180||/[\r\n]/.test(line))return null;
  if(!/^(?:who\s+(?:do i know|in my (?:network|contacts|relationships))\b|do i know\s+(?:anyone|anybody|any)\b|which\s+(?:people|contacts|relationships)\s+(?:do i know|in my (?:network|contacts|relationships))\b)/i.test(line))return null;
  return {state:"answer",offline:false,retainInput:false,evidence:[],
    message:"I can currently search saved job titles and employers. Broader network questions and geographic radius searches are not supported yet. Nothing was saved."};
}

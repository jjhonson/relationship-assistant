import {isNetworkQuestion,parseNetworkRadiusQuery} from "./network-query-intent";
import type {RelationshipRecord} from "./relationship-record";
import type {PersonEntryAnswer} from "./relationship-entry";
import {answerNetworkEmployerQuestion} from "./network-employer-lookup";
import {answerNetworkRoleQuestion} from "./network-role-lookup";

/** Local read-only network queries in Home. Recognized but unsupported
 * questions must not fall through to the memory write pipeline. */
export function answerNetworkQuestion(text:string,people:readonly RelationshipRecord[],today:string):PersonEntryAnswer|null{
  if (isNetworkQuestion(text) && parseNetworkRadiusQuery(text)) {
    return {state:"answer",offline:false,retainInput:false,evidence:[],
      message:"Open People and enter your radius question in the network search field. You can switch between List and Map there. Nothing was saved."};
  }
  const employer=answerNetworkEmployerQuestion(text,people,today);
  if(employer)return employer;
  const role=answerNetworkRoleQuestion(text,people,today);
  if(role)return role;
  if(!isNetworkQuestion(text))return null;
  return {state:"answer",offline:false,retainInput:false,evidence:[],
    message:"I can currently search saved job titles and employers. For a city-radius search, use People. Nothing was saved."};
}

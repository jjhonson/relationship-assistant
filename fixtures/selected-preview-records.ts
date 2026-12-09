import { applyContactAssertion } from "../src/lib/contact-assertions";
import { createManualRelationshipRecord, mergeInteractionIntoRelationship } from "../src/lib/relationship-record";
import { extractAttributedTurns } from "../src/lib/meeting-observations";
import { earlier } from "./selected-conversation";

export function selectedPreviewRecords() {
  const now=new Date("2026-11-15T18:00:00Z");
  const rowan=createManualRelationshipRecord("Rowan Vale",undefined,undefined,now);
  rowan.identities.push({id:"fictional-address",kind:"email",value:"rowan@example.test",source:"capture",confirmed:true,sourceIds:[],label:"Confirmed address"});
  // A second, dated manual source conflicts with an explicitly corrected city.
  const prior=extractAttributedTurns("Them: I live in Fir Bay.").extraction;
  const first=mergeInteractionIntoRelationship(rowan,prior,{id:"pasted:first",source:"manual",observedAt:"2025-08-11",label:"Workshop notes"},now);
  const corrected=applyContactAssertion(first,"Home location: Elm Bay","11111111-1111-4111-8111-111111111111",now).record;
  const {extraction}=extractAttributedTurns(earlier.map(t=>(t.actor==="me"?"Me: ":"Them: ")+t.text).join("\n"));
  // Expected interpretation of the pasted source. Its promise comes from
  // actual local extraction; shared history and the qualified plan are fixtures.
  extraction.durableFacts.push({existingFactId:"",category:"Personal",label:"Shared history",value:"Met recording the ferry interviews"},
    {existingFactId:"",category:"Interest",label:"Interest",value:"oral history"});
  extraction.activeThreads.push({existingThreadId:"",topic:"the listening booth",state:"Might open in December if volunteers are available",whyItMatters:"",nextChangeSignal:""});
  return [mergeInteractionIntoRelationship(corrected,extraction,{id:"pasted:workshop",source:"manual",observedAt:"2026-11-15",label:"Pasted workshop conversation"},now),
    createManualRelationshipRecord("Kit Finch",undefined,undefined,now)];
}

import { selectedPreviewRecords } from "./selected-preview-records";
import { commitmentCompletionCandidates, createManualRelationshipRecord, mergeInteractionIntoRelationship } from "../src/lib/relationship-record";
import { extractAttributedTurns } from "../src/lib/meeting-observations";
import { gmailCompletionTokens } from "../src/lib/commitment-evidence";
import { applyPersonImportMemory } from "../src/lib/gmail/person-import-memory";
import { planPersonImport } from "../src/lib/gmail/person-import";
import { createPersonalMoment } from "../src/lib/personal-moment";

// Private fictional seed only. The Gmail action integration suite exercises consent,
// one-use selection, body retrieval and mocked model transport separately.
export function relationshipDepthFixture() {
  const [rowan,kit] = selectedPreviewRecords();
  const earlier = mergeInteractionIntoRelationship(rowan,
    extractAttributedTurns("Them: I am going to the cabin next month.").extraction,
    {id:"pasted:autumn",source:"manual",label:"Autumn meeting",observedAt:"2026-10-12"});
  const day="2026-11-19";
  const when=new Date(day+"T18:00:00Z");
  const scope={personId:rowan.id,mailboxAddress:"owner@example.test",confirmedAddresses:["rowan@example.test"]};
  const plan=planPersonImport(scope,{truncated:false,messages:[{id:"guide-email",threadId:"guides",
    labelIds:["SENT"],internalDate:String(when.getTime()),payload:{headers:[
      {name:"From",value:scope.mailboxAddress},{name:"To",value:scope.confirmedAddresses[0]},
      {name:"Subject",value:"Workshop field guide"}]}}]});
  const candidates=commitmentCompletionCandidates(earlier,day).map(({token,loop,latestPromiseDay})=>({token,...loop,latestPromiseDay}));
  const completedCommitmentTokens=gmailCompletionTokens("I sent the field guide.","sent",rowan.personLabel,day,candidates);
  if (completedCommitmentTokens.length!==1) throw Error("Fictional delivery no longer matches its original promise.");
  const email=applyPersonImportMemory([earlier,kit],[],[],{scope,candidate:plan.candidates[0],
    extraction:{durableFacts:[],completedCommitmentTokens}},when,"UTC");
  if (email.kind!=="saved") throw Error("Expected an independent fictional Gmail source.");
  const longName=createManualRelationshipRecord("Alexandria Rowan-Hartwell Montgomery de la Vega");
  const moments=[createPersonalMoment({description:'I disliked the guitar documentary “River Strings”. The interviews felt rushed.'},when)];
  return {relationships:[email.record,kit,longName],moments};
}

import { relationshipDepthFixture } from "./relationship-depth";
import { captureLocalDay } from "../src/lib/capture-calendar";
import { createManualRelationshipRecord } from "../src/lib/relationship-record";

export function lisbonGuide(now:Date) {
  const day=captureLocalDay(now.toISOString());
  const person=createManualRelationshipRecord("Luz Vale",undefined,undefined,now);
  const source="pasted:tram-workshop";
  const fact={category:"Work" as const,label:"Work experience",value:"Maps step-free routes between Lisbon tram stops"};
  person.sources.push({id:source,source:"manual",label:"Tram accessibility workshop",observedAt:day,pastedObservations:{facts:[fact],topics:[]}});
  person.durableFacts.push({...fact,id:"tram-routes",sourceIds:[source],firstObservedAt:day,lastObservedAt:day});
  return person;
}
export function connectedContextFixture(now=new Date()) {
  const base=relationshipDepthFixture();
  base.relationships.push(lisbonGuide(now));
  for (const person of base.relationships) person.contactCadenceDays=0;
  return base;
}

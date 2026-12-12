import {newCaptureEvent} from "../src/lib/capture";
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
export function experiencedPerson(name:string,value:string,now:Date) {
  const person=createManualRelationshipRecord(name,undefined,undefined,now);
  const day=captureLocalDay(now.toISOString()), id="pasted:"+person.id;
  const fact={category:"Work" as const,label:"Work experience",value};
  person.sources.push({id,source:"manual",label:"Project conversation",observedAt:day,pastedObservations:{facts:[fact],topics:[]}});
  person.durableFacts.push({...fact,id:"experience:"+person.id,sourceIds:[id],firstObservedAt:day,lastObservedAt:day});
  return person;
}
export function connectedContextFixture(now=new Date()) {
  const base=relationshipDepthFixture();
  const longName=base.relationships.find(p=>p.personLabel.startsWith("Alexandria "))!;
  longName.identities.push({id:"fixture-calendar-address",kind:"email",value:"garden@example.test",source:"capture",confirmed:true,sourceIds:[],label:"Confirmed address"});
  const inez=experiencedPerson("Inez Hart","Organized a neighborhood seed exchange at the library",now);
  const mira=experiencedPerson("Mira Elm","Built tactile trail maps for a public garden",now);
  for (const [person,state] of [[inez,"Needs help making tactile trail maps"],[mira,"Needs help organizing a neighborhood seed exchange"]] as const){
    const source=person.sources.at(-1)!,topic="Looking for help";
    source.pastedObservations!.topics.push({topic,state});
    person.activeThreads.push({id:"need:"+person.id,topic,state,whyItMatters:"",nextChangeSignal:"",sourceIds:[source.id],lastObservedAt:source.observedAt});
  }
  const kit=experiencedPerson("Sylva Reed","Hosted a seed exchange for a neighborhood nursery",now);
  const previous = new Date(now.getTime()-42*86400000);
  const perrin = createManualRelationshipRecord("Perrin Ash",undefined,undefined,previous);
  const day = captureLocalDay(previous.toISOString()), topic="Trip to the coast", state="Plans to go to the coast next week";
  const source={id:"pasted:coast-trip",source:"manual" as const,label:"Garden workshop conversation",observedAt:day,
    pastedObservations:{facts:[],topics:[{topic,state}]}};
  perrin.sources.push(source);
  perrin.lastInteractionAt=day;
  perrin.activeThreads.push({id:"coast-trip",topic,state,sourceIds:[source.id],lastObservedAt:day,whyItMatters:"",nextChangeSignal:""});
  base.relationships.push(lisbonGuide(now),inez,mira,kit,perrin);
  for (const person of base.relationships) person.contactCadenceDays=0;
  const capture = newCaptureEvent("I met Neri Lark for the first time at the print workshop. We want to practice together.",null,now);
  return {...base, captures:[capture]};
}

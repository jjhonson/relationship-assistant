// Fictional v1 records shared by the offline and PostgreSQL recovery suites.
// This person predates identity/label collections; this capture predates household links.
import {createHash} from "node:crypto";
export const personId = "33333333-3333-4333-8333-333333333333";
const captureId = "44444444-4444-4444-8444-444444444444";
const roleId = "88888888-8888-4888-8888-888888888888";
const sourceId = "capture:" + captureId;
const day = "2026-11-22";
const instant = day + "T17:00:00.000Z";
const fact = { category: "Interest", label: "Running", value: "Considering a December 5K" };

const granolaId="granola:dddddddd-3333-4333-8333-333333333333";
const granolaFact={category:"Interest",label:"Studio craft",value:"glazing ceramics"};
const claim=createHash("sha256").update(JSON.stringify(Object.values(granolaFact))).digest("hex");
export const fixture = {
  version: 1,
  relationships: [{
    id: personId, personLabel: "Fictional Judy", createdAt: instant, updatedAt: instant,
    lastInteractionAt: day, gmailBaselineContactDay:day, classification: "Unknown", disposition: "Relationship worth managing",
    currentState: "Unclear", confidence: "Low", tags: [], unknowns: [],
    history: { earliestObservedMeaningfulInteraction: "", latestObservedMeaningfulInteraction: "",
      pattern: "", evidenceIds: [] },
    activeThreads: [], stewardshipOpportunities: [], reasonsToEngage: [],
    openLoops: [{ commitment: "Send the race schedule", owner: "User", status: "Open", sourceIds: [sourceId] }],
    sources: [
      { id: sourceId, source: "capture", label: "Fictional running conversation", observedAt: day,
        ownerObservations: [{ kind: "Interest", value: "oral history" }] },
      { id: "pasted:fictional-1", source: "transcript", observedAt: day, label: "Fictional pasted chat", referenceUrl: "https://notes.example.test/meeting/fixture" },
      { id:granolaId, source:"transcript", label:"Granola conversation",observedAt:day,
        granola:{scope:"a".repeat(64),noteId:"not_fictional00001",relationshipId:personId,version:instant,importedAt:instant,
          digest:"b".repeat(64),speakerReview:"named-pair",range:null,url:"https://notes.granola.ai/d/not_fictional00001",
          observations:{metadata:"e".repeat(64),threads:[{topic:"Studio",state:"Looking for space"}],promises:[]},
          spans:[{claim,turn:"c".repeat(64),factId:granolaId+":fact:0",from:instant,to:day+"T17:00:08.000Z"}]} },
      { id:"pasted:aaaa3333-3333-4333-8333-333333333333", source:"manual", label:"Manually pasted notes", observedAt:day,
        submissionDigest:"b".repeat(64), pastedObservations:{topics:[{topic:"Trail trip",state:"May be postponed"}],
          facts:[{category:"Interest",label:"Map project",value:"Sketching"}]} },
      { id:"pasted:eeeeeeee-3333-4333-8333-333333333333", source:"manual", label:"Manually pasted SMS exchange", observedAt:day,
        submissionDigest:"e".repeat(64), messageExchange:{localTime:null,topics:[{topic:"December 5K",state:"Postponed until spring"}]} },
    ],
    durableFacts: [{ ...fact, id: "fact:running", sourceIds: [sourceId], firstObservedAt: day, lastObservedAt: day,
      completionEvidence: { extension: ["third", "first"] } },
      {...granolaFact,id:granolaId+":fact:0",sourceIds:[granolaId],firstObservedAt:day,lastObservedAt:day}],
    actionableMemoryFeedback: [{ kind: "opportunity", key: "fictional", disposition: "Edit",
      originalText: "Already ran the race", originalContext: "The race", replacement: { text: "Might run it", context: "The race" },
      decidedAt: instant, sourceIds: [sourceId] }],
    correctionHistory: [{ id: "edit:fictional", before: "Ran a race", after: "Considering a race" }],
    dismissedConnectionCandidates: [{ basisId: "fictional-idea", sourceIds: [sourceId] }],
  }],
  captures: [{
    id: captureId, capturedAt: instant, source: "user-text", note: "My own fictional conversation note",
    reportedInteractionAt: day, contextRelationshipId: personId, status: "interpreted", summary: "A fictional running conversation",
    people: [{ name: "Fictional Judy", email: "", phone: "", company: "", jobTitle: "", city: "", linkedin: "",
      facts: [fact], resolution: "linked", relationshipId: personId, candidateIds: [personId] }],
    sharedDetails: ["Training starts next month"], otherPeople: [], commitments: [],
  }],
  moments: [{ id: "55555555-5555-4555-8555-555555555555", createdAt: instant,
    description: "Read a fictional article", reflection: "", url: "", consideration: "private" },
    {id:"55555555-5555-4555-8555-555555555556",createdAt:instant,description:"I plan to visit Lisbon",reflection:"",url:"",consideration:"private",
      homePlan:{day:"2026-11-29",feedback:{basis:"c".repeat(64),decision:"later",day}}},
    {id:"55555555-5555-4555-8555-555555555557",createdAt:instant,description:"Workshop planning",reflection:"",url:"",consideration:"private",
      submissionDigest:"calendar-grant:55555555-1111-4555-8555-555555555555",
      selectedEvent:{account:"studio@example.test",calendar:"studio",key:"d".repeat(64),personId,title:"Workshop planning",eventId:"fictional-instance",
        start:"2026-11-27T18:00:00.000Z",zone:"America/Denver",addressHash:"e".repeat(64),needsRefresh:true}}],
  connectionJourneys: [{
    id: "66666666-6666-4666-8666-666666666666", relationshipId: personId, startedAt: instant,
    subject: "The running group", basisId: "", basisSourceIds: [sourceId],
    events: [{ id: "77777777-7777-4777-8777-777777777777", kind: "reply_received",
      happenedOn: day, recordedAt: instant, summary: "Judy replied", outcome: "Still considering a 5K" }],
  }],
  roleAcceptances: [{ id: roleId, day, requests: [{ id: roleId, scope: "home" }], matches: [{ personId, sourceId }] }],
  calendarPreparation:{purpose:"upcoming-preparation-v1",id:"55555555-1111-4555-8555-555555555555",account:"studio@example.test",
    calendar:"studio",createdAt:instant,revision:1,refreshedAt:instant,coverage:"complete",excluded:[]},
  unknownFutureRootProperty: { retained: true },
};

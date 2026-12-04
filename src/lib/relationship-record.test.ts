import { describe, expect, it } from "vitest";
import {
  createDiscoveredRelationshipRecord,
  createManualRelationshipRecord,
  mergeInteractionIntoRelationship,
  replaceRelationshipIntention,
  replaceRelationshipLabels,
  type InteractionExtraction,
} from "./relationship-record";

const extraction: InteractionExtraction = {
  summary: "A personal catch-up with several evolving life and work threads.",
  relationshipContexts: ["Personal relationship"],
  relationshipRoles: [],
  tags: ["guitar", "Pinecrest", "real estate"],
  durableFacts: [
    { existingFactId: "", category: "Family", label: "Wife", value: "Allison" },
    { existingFactId: "", category: "Family", label: "Son", value: "Austin" },
    { existingFactId: "", category: "Location", label: "Home area", value: "Pinecrest" },
    { existingFactId: "", category: "Interest", label: "Interest", value: "Guitar" },
  ],
  activeThreads: [
    {
      existingThreadId: "",
      topic: "Pinecrest house renovation",
      state: "Permit received and renovation work is moving into execution.",
      whyItMatters: "The project followed a difficult contractor dispute and remains a major focus.",
      nextChangeSignal: "Meaningful construction progress or another project milestone.",
    },
    {
      existingThreadId: "",
      topic: "Allison's store relocation",
      state: "Evaluating a consequential relocation and build-out.",
      whyItMatters: "Brand support could make the move highly successful or create material business risk.",
      nextChangeSignal: "Decision or feedback from key brands.",
    },
  ],
  openLoops: [],
  stewardshipOpportunities: [
    {
      reason: "The house renovation should have meaningful new progress later.",
      trigger: "When the project has had time to move beyond permitting.",
    },
  ],
  unknowns: ["No exact follow-up date was agreed."],
};

describe("relationship discovery onboarding", () => {
  it("creates a low-confidence relationship from confirmed Gmail metadata without inventing history", () => {
    const record = createDiscoveredRelationshipRecord(
      {
        personLabel: "Mike Curtis",
        identity: {
          kind: "email",
          value: "MIKE@example.com ",
          source: "gmail",
          label: "Mike Curtis",
        },
        lastObservedAt: "2026-11-04",
        uncertainty: "Repeated correspondence observed",
        evidenceSummary: [
          "Messages were observed both sent and received.",
          "They span 5 dates and 4 threads.",
        ],
      },
      ["Former colleague", "Personal relationship"],
      ["Peer"],
      new Date("2026-11-11T12:00:00Z"),
    );

    expect(record.relationshipContexts).toEqual(["Former colleague", "Personal relationship"]);
    expect(record.relationshipRoles).toEqual(["Peer"]);
    expect(record.labelAuthority).toBe("user-confirmed");
    expect(record.inferredRelationshipContexts).toEqual([]);
    expect(record.classification).toBe("Friend or family");
    expect(record.lastInteractionAt).toBe("2026-11-04");
    expect(record.identities).toHaveLength(1);
    expect(record.identities[0]).toMatchObject({
      kind: "email",
      value: "mike@example.com",
      source: "gmail",
      confirmed: true,
    });
    expect(record.history.pattern).toContain("metadata-only Gmail discovery");
    expect(record.history.pattern).toContain("Repeated correspondence observed");
    expect(record.unknowns.join(" ")).toContain("have not been reconstructed");
    expect(record.durableFacts).toEqual([]);
    expect(record.activeThreads).toEqual([]);
  });

  it("supports multiple relationship contexts during lightweight confirmation", () => {
    const record = createManualRelationshipRecord(
      "Person B",
      ["Former colleague", "Personal relationship"],
      ["Peer", "Collaborator"],
    );

    expect(record.relationshipContexts).toEqual(["Former colleague", "Personal relationship"]);
    expect(record.relationshipRoles).toEqual(["Peer", "Collaborator"]);
  });
});

describe("relationship label correction", () => {
  it("replaces confirmed contexts and roles without disturbing accumulated memory", () => {
    const seeded = createManualRelationshipRecord(
      "Mike Curtis",
      ["Former colleague", "Professional contact"],
      ["Collaborator", "Peer"],
      new Date("2026-11-12T12:00:00Z"),
    );
    const withMemory = mergeInteractionIntoRelationship(
      seeded,
      extraction,
      {
        id: "transcript:mike",
        source: "transcript",
        observedAt: "2026-11-04",
        label: "Call transcript",
      },
      new Date("2026-11-12T13:00:00Z"),
    );

    const corrected = replaceRelationshipLabels(
      withMemory,
      ["Former colleague", "Personal relationship"],
      ["Peer"],
      new Date("2026-11-12T14:00:00Z"),
    );

    expect(corrected.relationshipContexts).toEqual(["Former colleague", "Personal relationship"]);
    expect(corrected.relationshipRoles).toEqual(["Peer"]);
    expect(corrected.labelAuthority).toBe("user-confirmed");
    expect(corrected.inferredRelationshipContexts).toEqual([]);
    expect(corrected.classification).toBe("Friend or family");
    expect(corrected.durableFacts).toEqual(withMemory.durableFacts);
    expect(corrected.activeThreads).toEqual(withMemory.activeThreads);
    expect(corrected.sources).toEqual(withMemory.sources);
  });
});

describe("user-set relationship intention", () => {
  it("keeps a chosen mode and desired outcome distinct from labels and inferred memory", () => {
    const original = createManualRelationshipRecord("Alex Rivera", "Recruiter", undefined, new Date("2026-11-14T10:00:00Z"));
    const directed = replaceRelationshipIntention(
      original,
      "Stay in Touch",
      "Stay a useful, recognizable professional contact without pretending we are close friends.",
      new Date("2026-11-14T11:00:00Z"),
    );
    const withInteraction = mergeInteractionIntoRelationship(directed, extraction, {
      id: "transcript:synthetic",
      source: "transcript",
      observedAt: "2026-11-14",
      label: "Synthetic example",
    }, new Date("2026-11-14T12:00:00Z"));

    expect(directed.intention).toEqual({
      mode: "Stay in Touch",
      desiredOutcome: "Stay a useful, recognizable professional contact without pretending we are close friends.",
      confirmedAt: "2026-11-14T11:00:00.000Z",
    });
    expect(withInteraction.intention).toEqual(directed.intention);
    expect(withInteraction.relationshipContexts).toEqual(["Recruiter"]);
    expect(withInteraction.durableFacts.length).toBeGreaterThan(0);
  });

  it("lets the user change or clear intention without touching relationship memory", () => {
    const original = createManualRelationshipRecord("Taylor Example");
    expect(original.intention).toBeNull();
    const connected = replaceRelationshipIntention(original, "Stay Connected", "  Share useful ideas.  ");
    const cleared = replaceRelationshipIntention(connected, null, "  ");

    expect(connected.intention?.desiredOutcome).toBe("Share useful ideas.");
    expect(cleared.intention).toBeNull();
    expect(cleared.relationshipContexts).toEqual(original.relationshipContexts);
    expect(cleared.sources).toEqual(original.sources);
  });

  it("refuses overlong intentions and unsupported modes", () => {
    const original = createManualRelationshipRecord("Sample Contact");
    expect(() => replaceRelationshipIntention(original, "Stay Close", "x".repeat(601))).toThrow("600 characters");
    expect(() => replaceRelationshipIntention(original, "Best Friend" as "Stay Close", ""))
      .toThrow("Invalid relationship intention mode");
  });
});

describe("relationship record interaction merge", () => {
  it("retains user-confirmed labels across repeated AI suggestions and tracks suggestion provenance", () => {
    const record = createManualRelationshipRecord(
      "Mike Curtis", ["Personal relationship", "Former colleague"], ["Peer"],
      new Date("2026-11-12T12:00:00Z"),
    );
    const proposed: InteractionExtraction = {
      ...extraction,
      relationshipContexts: ["Professional contact", "Personal relationship"],
      relationshipRoles: ["Friend", "Collaborator", "Peer"],
      durableFacts: [], activeThreads: [], openLoops: [], stewardshipOpportunities: [],
    };
    const first = mergeInteractionIntoRelationship(record, proposed, {
      id: "transcript:nov4", source: "transcript", observedAt: "2026-11-04", label: "Call transcript",
    });
    const second = mergeInteractionIntoRelationship(first, proposed, {
      id: "transcript:nov11", source: "transcript", observedAt: "2026-11-11", label: "Call transcript",
    });

    expect(second.relationshipContexts).toEqual(["Personal relationship", "Former colleague"]);
    expect(second.relationshipRoles).toEqual(["Peer"]);
    expect(second.classification).toBe("Friend or family");
    expect(second.inferredRelationshipContexts).toEqual([{
      value: "Professional contact",
      sourceIds: ["transcript:nov4", "transcript:nov11"],
      lastSuggestedAt: "2026-11-11", verification: "Unverified",
    }]);
    expect(second.inferredRelationshipRoles?.map((label) => label.value)).toEqual(["Friend", "Collaborator"]);
    expect(second.inferredRelationshipRoles?.[0].sourceIds).toEqual(["transcript:nov4", "transcript:nov11"]);
    expect(second.sources).toHaveLength(3);

    const confirmed = replaceRelationshipLabels(
      second, ["Personal relationship", "Former colleague"], ["Peer", "Collaborator"],
    );
    expect(confirmed.inferredRelationshipRoles?.map((label) => label.value)).toEqual(["Friend"]);
    expect(confirmed.relationshipRoles).toEqual(["Peer", "Collaborator"]);
    expect(confirmed.durableFacts).toEqual(second.durableFacts);
    expect(confirmed.sources).toEqual(second.sources);
  });

  it("does not falsely backfill old, mixed labels as user-confirmed", () => {
    const legacy = createManualRelationshipRecord("Older contact", ["Professional contact"], ["Friend"]);
    delete legacy.labelAuthority; // Simulate a record written before provenance tracking existed.
    const updated = mergeInteractionIntoRelationship(legacy, {
      ...extraction, relationshipContexts: ["Personal relationship"], relationshipRoles: ["Mentor"],
      durableFacts: [], activeThreads: [], openLoops: [], stewardshipOpportunities: [],
    }, { id: "transcript:new", source: "transcript", observedAt: "2026-11-13", label: "Call transcript" });
    expect(updated.labelAuthority).toBeUndefined();
    expect(updated.relationshipContexts).toEqual(["Professional contact"]);
    expect(updated.inferredRelationshipContexts?.[0].value).toBe("Personal relationship");
    const reviewed = replaceRelationshipLabels(updated, ["Personal relationship"], ["Peer"]);
    expect(reviewed.labelAuthority).toBe("user-confirmed");
    expect(reviewed.relationshipContexts).toEqual(["Personal relationship"]);
  });

  it("adds durable context, active threads, and stewardship opportunities without replacing user-confirmed relationship identity", () => {
    const record = createManualRelationshipRecord(
      "Matthew Strongin",
      "Former colleague",
      undefined,
      new Date("2026-11-01T12:00:00Z"),
    );

    const updated = mergeInteractionIntoRelationship(
      record,
      extraction,
      {
        id: "transcript:test",
        source: "transcript",
        observedAt: "2026-11-06",
        label: "Call transcript",
      },
      new Date("2026-11-10T12:00:00Z"),
    );

    expect(updated.relationshipContexts).toEqual(["Former colleague"]);
    expect(updated.labelAuthority).toBe("user-confirmed");
    expect(updated.inferredRelationshipContexts).toEqual([{
      value: "Personal relationship",
      sourceIds: ["transcript:test"],
      lastSuggestedAt: "2026-11-06",
      verification: "Unverified",
    }]);
    expect(updated.classification).toBe("Professional contact");
    expect(updated.currentState).toBe("Active");
    expect(updated.lastInteractionAt).toBe("2026-11-06");
    expect(updated.durableFacts.map((fact) => fact.value)).toEqual([
      "Allison",
      "Austin",
      "Pinecrest",
      "Guitar",
    ]);
    expect(updated.activeThreads.map((thread) => thread.topic)).toEqual([
      "Pinecrest house renovation",
      "Allison's store relocation",
    ]);
    expect(updated.stewardshipOpportunities).toHaveLength(1);
    expect(updated.sources.map((source) => source.id)).toContain("transcript:test");
  });

  it("preserves an unresolved earlier promise when a new promise is observed", () => {
    const record = createManualRelationshipRecord("Mike Curtis");
    const firstExtraction: InteractionExtraction = {
      ...extraction,
      durableFacts: [],
      activeThreads: [],
      openLoops: [{
        commitment: "Ping Jason after travel to schedule the product deep dive.",
        owner: "Mike",
        status: "Open",
      }],
      stewardshipOpportunities: [],
    };
    const first = mergeInteractionIntoRelationship(
      record,
      firstExtraction,
      {
        id: "transcript:nov4",
        source: "transcript",
        observedAt: "2026-11-04",
        label: "Call transcript",
      },
    );

    const secondExtraction: InteractionExtraction = {
      ...extraction,
      durableFacts: [],
      activeThreads: [],
      openLoops: [{
        commitment: "Reach out to schedule the next product walkthrough.",
        owner: "Mike",
        status: "Open",
      }],
      stewardshipOpportunities: [],
    };
    const second = mergeInteractionIntoRelationship(
      first,
      secondExtraction,
      {
        id: "transcript:nov11",
        source: "transcript",
        observedAt: "2026-11-11",
        label: "Call transcript",
      },
    );

    expect(first.openLoops).toHaveLength(1);
    expect(second.openLoops).toHaveLength(2);
    expect(second.openLoops[0]).toEqual(first.openLoops[0]);
    expect(second.openLoops[1].commitment).toBe("Reach out to schedule the next product walkthrough.");
    expect(second.openLoops[1].sourceIds).toEqual(["transcript:nov11"]);
  });

  it("updates an existing active thread instead of duplicating it", () => {
    const record = createManualRelationshipRecord("Person A");
    const first = mergeInteractionIntoRelationship(
      record,
      extraction,
      {
        id: "transcript:first",
        source: "transcript",
        observedAt: "2026-11-06",
        label: "Call transcript",
      },
    );

    const secondExtraction: InteractionExtraction = {
      ...extraction,
      durableFacts: [],
      activeThreads: [{
        existingThreadId: first.activeThreads[0].id,
        topic: "House construction progress",
        state: "Demolition is complete and construction is underway.",
        whyItMatters: "The project has moved into a new phase.",
        nextChangeSignal: "Major construction milestone.",
      }],
      stewardshipOpportunities: [{
        reason: "The house has moved into construction.",
        trigger: "A later construction milestone.",
      }],
    };
    const second = mergeInteractionIntoRelationship(
      first,
      secondExtraction,
      {
        id: "transcript:second",
        source: "transcript",
        observedAt: "2027-01-10",
        label: "Call transcript",
      },
    );

    expect(second.activeThreads).toHaveLength(first.activeThreads.length);
    expect(second.activeThreads[0].topic).toBe("House construction progress");
    expect(second.activeThreads[0].state).toContain("construction is underway");
    expect(second.activeThreads[0].sourceIds).toEqual(["transcript:first", "transcript:second"]);
    expect(second.stewardshipOpportunities).toHaveLength(1);
    expect(second.stewardshipOpportunities[0].reason).toContain("moved into construction");
  });
  it("does not let an inferred existing fact ID conflate home, office, or ambiguous location observations",()=>{
    const initial=mergeInteractionIntoRelationship(createManualRelationshipRecord("Fictional person"),{
      ...extraction,
      durableFacts:[{existingFactId:"",category:"Location",label:"City",value:"Home Town"}],
      activeThreads:[],openLoops:[],stewardshipOpportunities:[],
    },{id:"pasted:home",source:"manual",observedAt:"2026-11-20",label:"Conversation"});
    const home=initial.durableFacts[0];
    const updated=mergeInteractionIntoRelationship(initial,{
      ...extraction,
      durableFacts:[
        {existingFactId:home.id,category:"Work",label:"Work location",value:"Office Town"},
        {existingFactId:home.id,category:"Location",label:"Profile location",value:"Metro Area"},
        {existingFactId:home.id,category:"Location",label:"Location (unspecified)",value:"Other Town"},
      ],
      activeThreads:[],openLoops:[],stewardshipOpportunities:[],
    },{id:"pasted:later",source:"manual",observedAt:"2026-11-27",label:"Conversation"});
    expect(updated.durableFacts.find(fact=>fact.id===home.id)).toEqual(home);
    expect(updated.durableFacts.map(fact=>[fact.label,fact.value])).toEqual([
      ["City","Home Town"],["Work location","Office Town"],["Profile location","Metro Area"],["Location (unspecified)","Other Town"],
    ]);
    const move=mergeInteractionIntoRelationship(updated,{
      ...extraction,durableFacts:[{existingFactId:home.id,category:"Location",label:"City",value:"New Home Town"}],
      activeThreads:[],openLoops:[],stewardshipOpportunities:[],
    },{id:"pasted:move",source:"manual",observedAt:"2026-11-28",label:"Conversation"});
    expect(move.durableFacts.find(fact=>fact.id===home.id)).toEqual(home);
    expect(move.durableFacts).toEqual(expect.arrayContaining([expect.objectContaining({label:"City",value:"New Home Town"})]));
  });

  it("keeps earlier and newer promises when historical material omits them",()=>{
    const p=createManualRelationshipRecord("Fictional Robin");
    const early=mergeInteractionIntoRelationship(p,{...extraction,durableFacts:[],activeThreads:[],stewardshipOpportunities:[],
      openLoops:[{commitment:"Send the project overview.",owner:"User",status:"Open"}]},
      {id:"pasted:meeting",source:"manual",observedAt:"2026-11-18",label:"Manually pasted meeting or call"});
    const recent=mergeInteractionIntoRelationship(early,{...extraction,durableFacts:[],activeThreads:[],stewardshipOpportunities:[],
      openLoops:[...early.openLoops.map(({commitment,owner,status})=>({commitment,owner,status})),{commitment:"Review the next version.",owner:"User",status:"Open"}]},
      {id:"pasted:later",source:"manual",observedAt:"2026-11-23",label:"Manually pasted email conversation"});
    const reconciled=mergeInteractionIntoRelationship(recent,{...extraction,durableFacts:[],activeThreads:[],stewardshipOpportunities:[],openLoops:[]},
      {id:"pasted:followup",source:"manual",observedAt:"2026-11-19",label:"Manually pasted sent email"});
    expect(reconciled.openLoops.map(item=>item.commitment)).toEqual(["Send the project overview.","Review the next version."]);
    expect(reconciled.lastInteractionAt).toBe("2026-11-23");
  });

});


describe("contact observation chronology",()=>{
  it("does not let a model-issued fact ID rewrite an older title or reverse observation dates",()=>{
    const original=createManualRelationshipRecord("Fictional title history");
    const learned=mergeInteractionIntoRelationship(original,{...extraction,durableFacts:[
      {existingFactId:"",category:"Work",label:"Title",value:"Chief Financial Officer"}
    ]},{id:"pasted:title-new",source:"manual",label:"Newer meeting",observedAt:"2026-11-20"});
    const title=learned.durableFacts.find(f=>f.label==="Title")!;
    const withOlder=mergeInteractionIntoRelationship(learned,{...extraction,durableFacts:[
      {existingFactId:title.id,category:"Work",label:"Role",value:"VP Finance"}
    ]},{id:"pasted:title-old",source:"manual",label:"Older meeting",observedAt:"2025-11-20"});
    expect(withOlder.durableFacts.find(f=>f.id===title.id)).toEqual(title);
    expect(withOlder.durableFacts.find(f=>f.value==="VP Finance")?.lastObservedAt).toBe("2025-11-20");
    const repeated=mergeInteractionIntoRelationship(withOlder,{...extraction,durableFacts:[
      {existingFactId:title.id,category:"Work",label:"Title",value:"Chief Financial Officer"}
    ]},{id:"pasted:title-repeat",source:"manual",label:"Earlier confirmation",observedAt:"2026-01-01"});
    expect(repeated.durableFacts.find(f=>f.id===title.id)).toMatchObject({firstObservedAt:"2026-01-01",lastObservedAt:"2026-11-20"});
  });
});

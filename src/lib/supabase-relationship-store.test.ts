import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createManualRelationshipRecord } from "./relationship-record";
import type { PersonalMoment } from "./personal-moment";
import { reviewPersonGmailMemory } from "./gmail/person-import-removal";
import { relationshipContactFields } from "./relationship-overview";
import {
  addNamedPerson, correctOwnerObservation, saveInferredConversation, saveRoleUpdate, listRoleUpdates, retractRoleUpdate, correctSavedActionableMemory, getRelationship, listConnectionJourneys,
  saveRelationshipCadence, dismissSavedConnectionSuggestion,
  listPersonalMoments, saveConfirmedConnectionEvents,
  savePersonalMoment, saveRelationship, startConnectionJourney, savePersonGmailMemory, removePersonGmailSources, saveContactAssertion, saveNewCapture,
} from "./relationship-store";

const owner = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });

describe("fictional Next.js domain operations with remote storage selected", () => {
  let revision: number;
  let stored: Record<string, unknown> | null;
  let calls: string[];

  beforeEach(() => {
    revision = -1;
    stored = null;
    calls = [];
    vi.stubEnv("RA_STORAGE_BACKEND", "supabase");
    vi.stubEnv("RA_SUPABASE_URL", "https://example.supabase.co");
    vi.stubEnv("RA_SUPABASE_SECRET_KEY", "sb_secret_synthetic_fixture");
    vi.stubEnv("RA_DB_OWNER_ID", owner);
    vi.stubGlobal("fetch", vi.fn(async (url: string, options: RequestInit) => {
      const data = JSON.parse(String(options.body)) as Record<string, unknown>;
      calls.push(url);
      if (url.endsWith("/ra_store_read")) {
        return json(revision === -1 ? null : { revision, document: stored });
      }
      if (url.endsWith("/ra_store_write")) {
        if (data.p_expected_revision !== revision) return json({ code: "40001" }, 409);
        stored = structuredClone(data.p_document) as Record<string, unknown>;
        revision++;
        return json(revision);
      }
      return json({ code: "unexpected" }, 404);
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("round trips source-attributed owner context and applies an exact correction through the revisioned document", async () => {
    const id = await addNamedPerson("Rowan Vale","55555555-5555-4555-8555-555555555555");
    const plan = {kind:"Plan" as const,value:"Tell this person if I accept a new role"};
    const source = {id:"pasted:fixture",source:"manual" as const,label:"Fictional meeting",observedAt:"2026-11-11",ownerObservations:[plan]};
    await saveInferredConversation(id,{summary:"",openLoops:[],durableFacts:[],activeThreads:[],tags:[],relationshipRoles:[],relationshipContexts:[],unknowns:[],stewardshipOpportunities:[]},source);
    const update = await saveRoleUpdate(id,"Rowan Vale","66666666-6666-4666-8666-666666666666","2026-11-12");
    expect(await listRoleUpdates()).toMatchObject([{id:update.id,matches:[{personId:id,sourceId:source.id}]}]);
    const global = await saveRoleUpdate(undefined,undefined,"77777777-7777-4777-8777-777777777777","2026-11-12");
    expect(global.id).toBe(update.id);
    expect(await listRoleUpdates()).toHaveLength(1);
    await retractRoleUpdate(update.id);
    expect(await listRoleUpdates()).toEqual([]);
    await correctOwnerObservation(id,source.id,plan,"I enjoy bookbinding.");
    await expect(correctOwnerObservation(id,source.id,plan,"")).rejects.toThrow("changed");
    expect((await getRelationship(id))?.sources.find(s=>s.id===source.id)?.ownerObservations).toMatchObject([{kind:"Interest",value:"bookbinding",correctedAt:expect.any(String)}]);
    expect((await getRelationship(id))?.lastInteractionAt).toBe("2026-11-11");
  });

  it("preserves reviewed event and plan receipts when writing a legacy person's revisioned document", async () => {
    const {fixture:recoveryDocument} = await vi.importActual<{fixture:{moments:PersonalMoment[];calendarPreparation:unknown}}>("../../scripts/test/recovery-document.mjs");
    stored = structuredClone(recoveryDocument);
    revision = 3;
    expect(await listPersonalMoments()).toEqual(expect.arrayContaining([
      expect.objectContaining({homePlan:recoveryDocument.moments[1].homePlan}),
      expect.objectContaining({selectedEvent:recoveryDocument.moments[2].selectedEvent}),
    ]));
    await addNamedPerson("Fixture Reader", "55555555-5555-4555-8555-333333333333");
    expect(revision).toBe(4);
    expect(stored?.moments).toEqual(recoveryDocument.moments);
    expect(stored?.calendarPreparation).toEqual(recoveryDocument.calendarPreparation);
    expect(stored?.unknownFutureRootProperty).toEqual({retained:true});
  });

  it("preserves fictional people, moments, source corrections and two-event learning", async () => {
    const judy = createManualRelationshipRecord("Fictional Judy");
    const sourceId = "fictional-note:running";
    judy.sources.push({ id: sourceId, source: "manual", observedAt: "2026-11-20", label: "Fictional conversation" });
    judy.openLoops.push({
      owner: "Jason", status: "Open", commitment: "Send Judy a fictional race link.",
      sourceIds: [sourceId],
    });
    await saveRelationship(judy);
    expect((await getRelationship(judy.id))?.personLabel).toBe("Fictional Judy");

    const moment = await savePersonalMoment({ description: "A fictional article about training", consideration: "private" });
    expect((await listPersonalMoments())[0].id).toBe(moment.id);

    await correctSavedActionableMemory(judy.id, {
      kind: "open-loop", owner: "Jason", commitment: "Send Judy a fictional race link.",
    }, "Done");
    expect((await getRelationship(judy.id))?.actionableMemoryFeedback?.[0].disposition).toBe("Done");

    const journey = await startConnectionJourney(judy.id, "A fictional running article", "", "Jason");
    const events = await saveConfirmedConnectionEvents(judy.id, journey.id, [
      { kind: "sent", happenedOn: "2026-11-22", summary: "I sent a fictional running article.", outcome: "" },
      { kind: "reply_received", happenedOn: "2026-11-23",
        summary: "Judy replied about running.",
        outcome: "She is considering a local 5K but has not registered." },
    ], "2026-11-25", "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    expect(events.events).toHaveLength(2);
    expect((await listConnectionJourneys(judy.id))[0].events).toHaveLength(2);
    const learned = (await getRelationship(judy.id))!;
    expect(learned.durableFacts.some(f => f.value.includes("has not registered"))).toBe(true);
    expect(learned.sources.some(s => s.id === sourceId)).toBe(true);
    expect(stored?.relationships).toBeDefined();
    expect(stored?.moments).toBeDefined();
    expect(stored?.connectionJourneys).toBeDefined();
    expect(revision).toBeGreaterThan(3);
    expect(calls.every(url => url.includes("example.supabase.co/rest/v1/rpc/ra_store_"))).toBe(true);
  });
  it("persists an optional cadence and exact-cycle dismissal without modifying existing memory or dates", async () => {
    const p = createManualRelationshipRecord("Fictional Avery");
    p.lastInteractionAt = "2025-01-01";
    p.durableFacts.push({ id: "example", category: "Work", label: "Company", value: "Example Software",
      sourceIds: [p.sources[0].id], firstObservedAt: "2025-01-01", lastObservedAt: "2025-01-01" });
    await saveRelationship(p);
    await saveRelationshipCadence(p.id, 180);
    const chosen = (await getRelationship(p.id))!;
    expect(chosen.contactCadenceDays).toBe(180);
    expect(chosen.lastInteractionAt).toBe(p.lastInteractionAt);
    expect(chosen.durableFacts).toEqual(p.durableFacts);
    expect(chosen.sources).toEqual(p.sources);
    await expect(dismissSavedConnectionSuggestion(p.id, "cadence:2025-01-02:180", "Jason")).rejects.toThrow("no longer current");
    await dismissSavedConnectionSuggestion(p.id, "cadence:2025-01-01:180", "Jason");
    expect((await getRelationship(p.id))?.dismissedCadenceCycle).toBe("cadence:2025-01-01:180");
    await saveRelationshipCadence(p.id, 0);
    expect((await getRelationship(p.id))?.contactCadenceDays).toBe(0);
    await saveRelationshipCadence(p.id, undefined);
    expect((await getRelationship(p.id))?.contactCadenceDays).toBeUndefined();
    expect((await getRelationship(p.id))?.durableFacts).toEqual(p.durableFacts);
  });

  it("atomically saves structured Gmail provenance and skips a replay in the existing private document", async () => {
    const person = createManualRelationshipRecord("Fictional Gmail contact");
    await saveRelationship(person);
    const input = {
      scope: { personId: person.id, mailboxAddress: "owner@example.test", confirmedAddresses: ["alex@example.test"] },
      candidate: { providerKey: "gmail:owner@example.test:message-fixture", messageId: "message-fixture",
        threadId: "thread-fixture", observedAt: "2025-11-20T15:00:00.000Z",
        direction: "received" as const, contactAddress: "alex@example.test" },
      extraction: { durableFacts: [{ category: "Work" as const, label: "Company", value: "Example Software", existingFactId: "" }] },
    };
    expect(await savePersonGmailMemory(input)).toMatchObject({ kind: "saved", relationshipId: person.id, deferredFactCount: 0 });
    expect(await savePersonGmailMemory(input)).toEqual({ kind: "duplicate", relationshipId: person.id });
    const saved = (await getRelationship(person.id))!;
    expect(saved.sources.filter((source) => source.gmailImport)).toHaveLength(1);
    expect(saved.sources.at(-1)?.gmailImport?.providerKey).toBe(input.candidate.providerKey);
    expect(saved.durableFacts.map((fact) => fact.value)).toEqual(["alex@example.test", "Example Software"]);
    expect(saved.lastInteractionAt).toBe("2025-11-20");
    expect(calls.every(url => url.includes("example.supabase.co/rest/v1/rpc/ra_store_"))).toBe(true);
  });

  it("removes reviewed Gmail sources atomically while retaining an independent person and manual facts", async () => {
    const person = createManualRelationshipRecord("Fictional removal contact");
    person.lastInteractionAt = "2025-10-01";
    person.sources.push({ id: "pasted:manual-fixture", source: "transcript", observedAt: "2025-10-01", label: "Manual conversation" });
    person.durableFacts.push({ id: "manual-fact", category: "Work", label: "Company", value: "Example Software",
      firstObservedAt: "2025-10-01", lastObservedAt: "2025-10-01", sourceIds: ["pasted:manual-fixture"] });
    const other = createManualRelationshipRecord("Fictional separate contact");
    await saveRelationship(person);
    await saveRelationship(other);
    const input = {
      scope: { personId: person.id, mailboxAddress: "owner@example.test", confirmedAddresses: ["alex@example.test"] },
      candidate: { providerKey: "gmail:owner@example.test:message-removal", messageId: "message-removal",
        threadId: "thread-fixture", observedAt: "2025-11-20T15:00:00.000Z",
        direction: "received" as const, contactAddress: "alex@example.test" },
      extraction: { durableFacts: [{ category: "Work" as const, label: "Company", value: "Example Software", existingFactId: "" }] },
    };
    await savePersonGmailMemory(input);
    const saved = (await getRelationship(person.id))!;
    const review = reviewPersonGmailMemory(saved);
    expect(review.sources).toHaveLength(1);
    const beforeRemoval = revision;
    await expect(removePersonGmailSources(person.id, [review.sources[0].id], "stale-review")).rejects.toThrow("changed");
    expect(revision).toBe(beforeRemoval);
    expect(await removePersonGmailSources(person.id, [review.sources[0].id], review.version))
      .toEqual({ removedMessages: 1, removedFacts: 1, preservedFacts: 1 });
    const updated = (await getRelationship(person.id))!;
    expect(updated.sources).toEqual(person.sources);
    expect(updated.durableFacts).toEqual(person.durableFacts);
    expect(updated.lastInteractionAt).toBe("2025-10-01");
    expect(await getRelationship(other.id)).toMatchObject({ id: other.id, personLabel: other.personLabel, sources: other.sources });
    expect(await savePersonGmailMemory(input)).toMatchObject({ kind: "needs-review", reason: "memory-removed" });
    expect((await getRelationship(person.id))?.sources).toEqual(person.sources);
  });

  it("persists an owner-confirmed contact value atomically and refuses reused request IDs",async()=>{
    const person=createManualRelationshipRecord("Fictional contact correction");
    person.lastInteractionAt="2025-10-01";
    person.sources.push({id:"fixture-title",source:"manual",label:"Original note",observedAt:"2025-10-01"});
    person.durableFacts.push({id:"old-title",category:"Work",label:"Title",value:"VP Finance",
      sourceIds:["fixture-title"],firstObservedAt:"2025-10-01",lastObservedAt:"2025-10-01"});
    const other=createManualRelationshipRecord("Fictional unrelated contact");
    await saveRelationship(person);await saveRelationship(other);
    const requestId="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
    const text="Title: CFO";
    expect(await saveContactAssertion(person.id,text,requestId,person.personLabel)).toMatchObject({duplicate:false});
    expect(await saveContactAssertion(person.id,text,requestId,person.personLabel)).toMatchObject({duplicate:true});
    await expect(saveContactAssertion(other.id,text,requestId,other.personLabel)).rejects.toThrow("different material");
    await expect(saveContactAssertion(person.id,"Title: CEO",requestId,person.personLabel)).rejects.toThrow("different material");
    await expect(saveNewCapture("Another note",person.id,{requestId})).rejects.toThrow("different material");
    const saved=(await getRelationship(person.id))!;
    expect(saved.lastInteractionAt).toBe(person.lastInteractionAt);
    expect(saved.durableFacts).toEqual(person.durableFacts);
    expect(saved.sources.filter(source=>source.contactAssertion)).toHaveLength(1);
    expect(relationshipContactFields(saved,"2099-01-01").find(field=>field.label==="Title")?.primary?.value).toBe("Chief Financial Officer");
    expect((await getRelationship(other.id))?.sources).toEqual(other.sources);
  });

  it("persists a multi-field email assertion and rejects cross-person duplicates atomically",async()=>{
    const first=createManualRelationshipRecord("Fictional first contact"), second=createManualRelationshipRecord("Fictional second contact");
    await saveRelationship(first);await saveRelationship(second);
    const firstId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaab",secondId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaac";
    const text="Title: CEO\nEmail: fictional@example.test\nLinkedIn: https://www.linkedin.com/in/fictional-first/";
    expect(await saveContactAssertion(first.id,text,firstId,first.personLabel)).toMatchObject({duplicate:false});
    expect(await saveContactAssertion(first.id,text,firstId,first.personLabel)).toMatchObject({duplicate:true});
    expect(relationshipContactFields((await getRelationship(first.id))!,"2099-01-01").find(field=>field.label==="Email")?.primary?.value).toBe("fictional@example.test");
    await expect(saveContactAssertion(second.id,"Title: CFO\nEmail: FICTIONAL@example.test",secondId,second.personLabel)).rejects.toThrow("already associated");
    expect(await getRelationship(second.id)).toEqual(second);
  });

});

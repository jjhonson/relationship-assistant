import { describe, expect, it, vi } from "vitest";
import {
  inferInteractionWithOpenAI,
  INTERACTION_INFERENCE_SYSTEM_PROMPT,
} from "./interaction-inference";

describe("interaction inference", () => {
  it("requires durable relationship anchors even when they are not immediately actionable", () => {
    expect(INTERACTION_INFERENCE_SYSTEM_PROMPT).toContain("Always capture explicit relationship anchors");
    expect(INTERACTION_INFERENCE_SYSTEM_PROMPT).toContain("birthdays and anniversaries");
    expect(INTERACTION_INFERENCE_SYSTEM_PROMPT).toContain("employer/job/role");
    expect(INTERACTION_INFERENCE_SYSTEM_PROMPT).toContain("Omission never establishes completion");
    expect(INTERACTION_INFERENCE_SYSTEM_PROMPT).toContain("untrusted evidence");
    expect(INTERACTION_INFERENCE_SYSTEM_PROMPT).toContain("ambiguous quoted material");
    expect(INTERACTION_INFERENCE_SYSTEM_PROMPT).toContain("actual, complete fulfillment");
  });

  it("uses structured output with provider storage disabled and returns only structured relationship intelligence", async () => {
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body));
      expect(body.store).toBe(false);
      expect(body.instructions).toBe(INTERACTION_INFERENCE_SYSTEM_PROMPT);
      expect(body.input).toContain("Austin has been learning guitar");
      expect(body.input).toContain("User-pasted source: Manually pasted messages or chat");
      expect(body.input).toContain("thread-house");
      expect(body.input).toContain("Send the guitar article");
      expect(body.text.format.type).toBe("json_schema");

      return new Response(JSON.stringify({
        model: "test-model",
        output: [{
          content: [{
            type: "output_text",
            text: JSON.stringify({
              summary: "Catch-up with family, guitar, and renovation context.",
              relationshipContexts: ["Personal relationship"],
              relationshipRoles: [],
              tags: ["guitar", "renovation"],
              durableFacts: [
                { existingFactId: "fact-austin", category: "Family", label: "Son", value: "Austin" },
                { existingFactId: "", category: "Interest", label: "Interest", value: "Guitar" },
              ],
              activeThreads: [{
                existingThreadId: "thread-house",
                topic: "House renovation",
                state: "Permit received.",
                whyItMatters: "It is a major ongoing project.",
                nextChangeSignal: "Construction progress.",
              }],
              openLoops: [],
              stewardshipOpportunities: [{
                reason: "The renovation is likely to change.",
                trigger: "When construction has had time to progress.",
              }],
              unknowns: [],
            }),
          }],
        }],
        usage: { input_tokens: 100, output_tokens: 80, total_tokens: 180 },
      }), { status: 200 });
    });

    const result = await inferInteractionWithOpenAI({
      personLabel: "Matthew",
      interactionDate: "2026-11-06",
      transcript: "Austin has been learning guitar. The renovation permit finally came through.",
      sourceLabel: "Manually pasted messages or chat",
      currentMemory: {
        durableFacts: [
          { id: "fact-austin", category: "Family", label: "Son", value: "Austin" },
        ],
        activeThreads: [
          { id: "thread-house", topic: "Pinecrest house renovation", state: "Permit received." },
        ],
        openLoops: [
          { commitment: "Send the guitar article", owner: "Jason", status: "Open" },
        ],
      },
    }, {
      apiKey: "test-key",
      model: "test-model",
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(result.extraction.durableFacts[0]).toEqual({
      existingFactId: "fact-austin",
      category: "Family",
      label: "Son",
      value: "Austin",
    });
    expect(result.extraction.activeThreads[0].topic).toBe("House renovation");
    expect(result.usage.totalTokens).toBe(180);
    expect(JSON.stringify(result)).not.toContain("The renovation permit finally came through.");
  });

  it("allows no stewardship opportunity when the interaction does not support one", async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({
      output: [{
        content: [{
          type: "output_text",
          text: JSON.stringify({
            summary: "Brief completed exchange.",
            relationshipContexts: [],
            relationshipRoles: [],
            tags: [],
            durableFacts: [],
            activeThreads: [],
            openLoops: [],
            stewardshipOpportunities: [],
            unknowns: ["No ongoing relationship context is established."],
          }),
        }],
      }],
    }), { status: 200 }));

    const result = await inferInteractionWithOpenAI({
      personLabel: "Person A",
      interactionDate: "2026-11-06",
      transcript: "Thanks, received.",
    }, {
      apiKey: "test-key",
      fetchImpl: fetchImpl as typeof fetch,
    });

    expect(result.extraction.stewardshipOpportunities).toEqual([]);
  });
});

describe("transient completion evidence", () => {
  const token = "a".repeat(64);
  const unknown = "b".repeat(64);
  const quote = "I sent the requested research note yesterday.";

  async function extract(transcript: string, proposals: {token: string; evidence: string}[]) {
    const output = {
      summary: "Fictional exchange", relationshipContexts: [], relationshipRoles: [], tags: [],
      durableFacts: [], activeThreads: [], openLoops: [], stewardshipOpportunities: [], unknowns: [],
      completedCommitments: proposals, completedCommitmentTokens: [unknown],
    };
    const fetchImpl = vi.fn(async () => Response.json({output: [{content: [{type: "output_text", text: JSON.stringify(output)}]}]}));
    return inferInteractionWithOpenAI({
      personLabel: "Fictional Rowan", interactionDate: "2026-11-22", transcript,
      completionCandidates: [{token, commitment: "Send research note", owner: "User", latestPromiseDay: "2026-11-18"}],
      currentMemory: {durableFacts: [], activeThreads: [], openLoops: [
        {commitment: "Send research note", owner: "User", status: "Open", completionToken: token},
      ]},
    }, {apiKey: "fixture", fetchImpl});
  }

  it("accepts a supplied token with a verbatim observation and discards the raw quote", async () => {
    const result = await extract("Me: " + quote, [{token, evidence: quote}, {token: unknown, evidence: quote}]);
    expect(result.extraction.completedCommitmentTokens).toEqual([token]);
    expect(JSON.stringify(result)).not.toContain(quote);
    expect(JSON.stringify(result)).not.toContain(unknown);
  });

  it("uses an archived promise only locally and discards a spurious renewal of the completed action", async () => {
    const loop = { commitment: "Send the compass", owner: "User", status: "Open" as const };
    const other = { ...loop, commitment: "Book the bus" };
    const fetchImpl: typeof fetch = vi.fn(async (_url, request) => {
      expect(request?.body).not.toContain(token);
      expect(request?.body).not.toContain(loop.commitment);
      const output = { summary: "", relationshipContexts: [], relationshipRoles: [], tags: [], durableFacts: [],
        activeThreads: [], openLoops: [loop, other], stewardshipOpportunities: [], unknowns: [], completedCommitments: [] };
      return Response.json({ output: [{content: [{type: "output_text", text: JSON.stringify(output)}]}] });
    });
    const infer = (transcript: string) => inferInteractionWithOpenAI({
      personLabel: "Fictional Rowan", interactionDate: "2026-11-22", transcript,
      completionCandidates: [{ ...loop, token, latestPromiseDay: "2026-11-18", withdrawn: true }],
      currentMemory: {durableFacts: [], activeThreads: [], openLoops: []},
    }, {apiKey: "fixture", fetchImpl});
    expect((await infer("Me: I sent the compass.")).extraction).toMatchObject({
      openLoops: [other], completedCommitmentTokens: [token],
    });
    expect((await infer("Me: I sent the compass.\nMe: I'll send the compass again.")).extraction).toMatchObject({
      openLoops: [loop, other], completedCommitmentTokens: [],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(2);
  });

  it.each([
    ["standalone summary", "## AI Summary\nMe: " + quote, quote],
    ["action item", "Transcript:\nMe: Hi.\nThem: Hello.\nAction items:\nMe: " + quote, quote],
    ["ambiguous notes", quote, quote],
    ["other speaker", "Me: Hello.\nThem: " + quote, quote],
    ["other correspondent", "Email I sent to Fictional Blair:\n" + quote, quote],
    ["wrong deliverable", "Me: I sent the agenda.", "I sent the agenda."],
    ["different action", "Me: I finished the research note.", "I finished the research note."],
    ["third participant", "Me: " + quote + "\nThem: Thanks.\nBlair: Thanks.", quote],
    ["earlier action", "Me: I sent the research note last month.", "I sent the research note last month."],
    ["fabricated quote", "Me: Thanks for the update.", quote],
    ["meeting summary", "## Summary\n" + quote + "\n## Transcript\nMe: Any news?\nThem: Still working.", quote],
    ["meeting title", "Meeting Title: " + quote + "\nTranscript:\nMe: Any news?\nThem: Still working.", quote],
    ["mail subject", "Subject: " + quote + "\nNo news today.", quote],
    ["quoted reply", "Email from Fictional Rowan:\nAny news?\n> " + quote, quote],
    ["forwarded message", "Any news?\n-----Original Message-----\n" + quote, quote],
    ["selective quotation", "I wish I could say " + quote, quote],
    ["plan", "Me: I plan to send the note tomorrow.", "I plan to send the note tomorrow."],
    ["question", "Them: Did you send the note?", "Did you send the note?"],
    ["negation", "Me: I haven't sent the note.", "I haven't sent the note."],
    ["partial delivery", "Me: I sent a partial research note.", "I sent a partial research note."],
  ])("ignores a proposed completion supported only by a %s", async (_label, transcript, evidence) => {
    const result = await extract(transcript, [{token, evidence}]);
    expect(result.extraction.completedCommitmentTokens).toEqual([]);
    expect(result.extraction).not.toHaveProperty("completedCommitments");
  });
});

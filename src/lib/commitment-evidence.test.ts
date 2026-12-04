import { describe, expect, it } from "vitest";
import { gmailCompletionTokens, pastedCompletionTokens } from "./commitment-evidence";

const person = "Fictional Rowan";
const user = { token: "user-note", owner: "User", commitment: "Send the field guide", latestPromiseDay: "2026-11-18" };
const contact = { ...user, token: "contact-note", owner: person };
const day = "2026-11-19";
const report = "I sent the field guide.";
const gmail = (body: string, direction: "sent" | "received" = "sent") =>
  gmailCompletionTokens(body, direction, person, day, [user, contact]);

describe("local actor, deliverable and chronology checks", () => {
  it("attributes a direct authored delivery only to its sender", () => {
    expect(gmail("Here is the field guide: https://example.test/guide")).toEqual([user.token]);
    expect(gmail(report, "received")).toEqual([contact.token]);
    expect(gmail(report + "\n\nOn Friday, Blair wrote:\n> I sent another guide.")).toEqual([user.token]);
    expect(gmail("Here is a link: https://example.test/guide")).toEqual([]);
  });
  it.each(["I sent the field guide yesterday.", "I sent the field guide to Quinn.", "I sent part of the field guide.",
    "I will send the field guide.", "I sent the field guide.\nActually it was the wrong file.", "Blair wrote:\n" + report,
    "I sent the agenda.", "I've started the field guide.", "If I sent the field guide, can you check?"])(
    "holds an unsupported report: %s", body => expect(gmail(body)).toEqual([]));
  it("checks the selected recipient, promised channel and surrounding dialogue", () => {
    const mailPromise = { ...user, commitment: "Email the field guide" };
    expect(gmail("Hi Fictional Rowan,\n" + report)).toEqual([user.token]);
    expect(gmail("Hi Blair,\n" + report)).toEqual([]);
    expect(gmailCompletionTokens("I shared the field guide.", "sent", person, day, [mailPromise])).toEqual([]);
    expect(gmailCompletionTokens("I emailed the field guide.", "sent", person, day, [mailPromise])).toEqual([user.token]);
    for (const text of ["Them: What did you do last month?\nMe: " + report,
      "Me: " + report + "\nThem: Only the first half arrived.",
      "Participants: Me, Fictional Blair\nTranscript:\nMe: " + report + "\nThem: Thanks."]) {
      expect(pastedCompletionTokens(text, person, day, [user], [{ token: user.token, evidence: report }])).toEqual([]);
    }
  });
  it("requires one promise on the cited basis and an attributable statement", () => {
    const cited = [{token: user.token, evidence: report}];
    const transcript = "## Summary\nA guide was discussed.\n## Transcript\nMe: " + report + "\nThem: Thanks.";
    expect(pastedCompletionTokens(transcript, person, day, [user, contact], cited)).toEqual([user.token]);
    expect(pastedCompletionTokens(transcript, person, day, [user, {...user, token: "other"}], cited)).toEqual([]);
    expect(pastedCompletionTokens("Email from Fictional Rowan:\n" + report, person, day, [user, contact], cited)).toEqual([]);
  });
});

import { describe, it, expect } from "vitest";
import { planMessageExchange } from "./message-exchange-plan";
import { createManualRelationshipRecord } from "./relationship-record";
import { looksLikePastedConversation } from "./conversational-capture";
import type { HomeCaptureChoices } from "./home-direct-capture";

const rowan = createManualRelationshipRecord("Rowan Vale");
const kit = createManualRelationshipRecord("Kit Finch");
const people = [rowan,kit];
const raw = "11/26/2026, 09:10 - Me: I am building a wind harp.\n11/26/2026, 09:11 - Rowan Vale: I enjoy field\nrecording!";
const plan = (text:string,choices?:HomeCaptureChoices,context?:string) =>
  planMessageExchange(text,people,"2026-12-01","Owner",context,choices);

describe("a deliberately copied direct exchange", () => {
  it("uses declared source and local date, keeping the second line with its speaker", () => {
    expect(looksLikePastedConversation(raw)).toBe(true);
    expect(plan(raw)).toMatchObject({state:"clarify",field:"channel"});
    expect(plan("WhatsApp\n"+raw)).toMatchObject({state:"ready",day:"2026-11-26",owner:"Me",
      localTime:["09:10","09:11"],sourceLabel:"Manually pasted WhatsApp exchange",
      dialogue:"Me: I am building a wind harp.\nThem: I enjoy field\n  recording!"});
    expect(plan("iMessage with Rowan Vale on 2026-11-26\nThem: How are you?\nMe: Fine.")).toMatchObject({state:"ready",day:"2026-11-26",localTime:null});
  });
  it("asks for the missing date, pair or attribution and rejects inconsistent evidence", () => {
    const ambiguous="WhatsApp\n"+raw.replaceAll("11/26/2026","03/04/2026");
    expect(plan(ambiguous)).toMatchObject({field:"date"});
    expect(plan(ambiguous,{interactionDate:"2026-04-03"})).toMatchObject({state:"ready"});
    expect(plan(ambiguous,{interactionDate:"2026-05-03"})).toMatchObject({state:"answer"});
    expect(plan("SMS\nSpeaker 1: Hi.\nSpeaker 2: Hello.")).toMatchObject({field:"person"});
    expect(plan("SMS\nSpeaker 1: Hi.\nSpeaker 2: Hello.",{},kit.id)).toMatchObject({field:"speaker"});
    expect(plan("SMS with Kit Finch\nHi there\nHow are you?")).toMatchObject({state:"answer",message:expect.stringContaining("Me:")});
    expect(plan("WhatsApp\n"+raw,{},kit.id)).toMatchObject({state:"answer"});
    expect(plan("WhatsApp\n"+raw,{ownerSpeaker:"Rowan Vale"})).toMatchObject({state:"answer"});
    expect(plan("WhatsApp\n"+raw+"\n11/27/2026, 10:00 - Me: Thanks.",{interactionDate:"2026-11-26"})).toMatchObject({state:"answer",message:expect.stringContaining("one day")});
    expect(plan("WhatsApp\n"+raw+"\n11/26/2026, 11:00 - Kit Finch: Hello.")).toMatchObject({state:"answer"});
    const namesake = createManualRelationshipRecord(rowan.personLabel);
    expect(planMessageExchange("WhatsApp\n"+raw,[rowan,namesake],"2026-12-01","Owner")).toMatchObject({field:"person"});
  });
  it("withholds a whole quoted turn, forwarded text, notices and contact details", () => {
    const text = "WhatsApp\n"+raw+"\n11/26/2026, 09:12 - Me: Forwarded\nMy child’s name is Ash.\n11/26/2026, 09:13 - Rowan Vale: > I work at Clay Studio.\n11/26/2026, 09:14 - Me: <Media omitted>\n11/26/2026, 09:15 - Rowan Vale: Contact redacted@example.test\n11/26/2026, 09:16 - Rowan Vale: ‘I don't like the film.’";
    expect(plan(text)).toMatchObject({state:"ready",dialogue:"Me: I am building a wind harp.\nThem: I enjoy field\n  recording!"});
    expect(plan("SMS with Kit Finch\nMe: Forwarded\nThem: I enjoy ceramics.")).toMatchObject({state:"answer"});
  });
});

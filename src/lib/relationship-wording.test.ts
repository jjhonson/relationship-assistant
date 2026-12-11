import { describe, expect, it, vi } from "vitest";
import { releasePreviewRecords } from "../../fixtures/release-preview";
import { relationshipVoice } from "./relationship-wording";
import { dialogueInputLabel } from "./dialogue-input-label";
import { handleDialogueTurn } from "./dialogue-turn";
import { prepareConversation } from "./dialogue-recall";
import { conversationTakeaways } from "./conversation-takeaways";

describe("the reader's perspective", () => {
  it("uses second person outside quotations and preserves names when identity is ambiguous", () => {
    const [record] = releasePreviewRecords();
    const say = relationshipVoice(record,"Emery Fen");
    expect(say("The owner had received the map. Emery Fen was there.")).toBe("You had received the map. You were there.");
    expect(say("Emery Fen’s map was with the owner.")).toBe("Your map was with you.");
    expect(say('The owner recalled “The owner was at the cabin.”')).toBe('You recalled “The owner was at the cabin.”');
    expect(say("Emery Fen said, 'The owner was there.'")).toBe("Emery Fen said, 'The owner was there.'");
    expect(say("The owner of the shop had received it.")).toBe("The owner of the shop had received it.");
    expect(relationshipVoice(record,"Emery")("Emery was there.")).toBe("Emery was there.");
    expect(relationshipVoice(record,"Emery")("Emery was there.",true)).toBe("You were there.");
    expect(relationshipVoice(record,"Emery")("Emery Moss was there.",true)).toBe("Emery Moss was there.");
    expect(relationshipVoice(record,record.personLabel)(record.personLabel+" received it.")).toContain(record.personLabel);
  });
  it("presents the saved interpretation consistently while retaining the original fact", () => {
    const [record] = releasePreviewRecords();
    const source = record.sources.find(s=>s.observedAt==="2026-11-15")!;
    record.durableFacts.push({id:"received",category:"Personal",label:"Shared history",value:"The owner had received the lantern.",
      firstObservedAt:source.observedAt,lastObservedAt:source.observedAt,sourceIds:[source.id]});
    const before = structuredClone(record);
    expect(conversationTakeaways(record,source)).toContainEqual({label:"Shared history",value:"You had received the lantern."});
    expect(prepareConversation(record,[],"2026-12-06").message).toContain("You had received the lantern.");
    expect(record).toEqual(before);
  });
});
describe("transient contextual replies", () => {
  it("displays a recognized correction and an ordinary contextual question independent of the clipboard", () => {
    for (const pasted of [true,false]) {
      expect(dialogueInputLabel("River is their sibling.",{contextualReply:true,pasted})).toBe("River is their sibling.");
      expect(dialogueInputLabel("Through the local studio",{contextualReply:true,pasted})).toBe("Through the local studio");
      expect(dialogueInputLabel("Could you remind me what we discussed?",{pasted,personQuestion:true})).toBe("Could you remind me what we discussed?");
    }
    for (const text of ["Who was there? From: Aster", "River is their sibling. Here is the letter.", "I meant Aster — their private message", "Aster wrote, ‘Where is it?’"]) {
      expect(dialogueInputLabel(text,{contextualReply:true,pasted:true,awaitingName:true,personQuestion:true})).toBe("Pasted material submitted");
    }
    expect(dialogueInputLabel("Our unrecognized private material",{pasted:true})).toBe("Pasted material submitted");
  });
  it("resolves a name clarification in the active preparation without writing", async () => {
    const people = releasePreviewRecords();
    expect(dialogueInputLabel("I meant Rowan Vale.",{pasted:true,awaitingName:true})).toBe("I meant Rowan Vale.");
    const write=vi.fn();
    const result = await handleDialogueTurn({text:"I meant Rowan Vale.",submissionId:"fictional",dialogue:{awaiting:"Prepare for a conversation"}},people,"2026-12-06",write);
    expect(result?.message).toContain("You and Rowan met at a recording workshop");
    expect(result).toMatchObject({dialogue:{personId:people[0].id,personLabel:"Rowan Vale"}});
    expect(write).not.toHaveBeenCalled();
  });
});

import {looksLikePastedConversation} from "./conversational-capture";

// This path retains the owner's wording. Ambiguous copies use the existing
// conversation review, even when a client explicitly requests a note.
export function authoredNoteEligible(value: string) {
  const note = value.trim();
  return !!note && note.length <= 5000 && !looksLikePastedConversation(note) &&
    !/(?:^|\n)\s*(?:[>"“]|(?:[\p{L}][\p{L}\p{M} .’'-]{0,48}|\d{1,2}:\d{2})\s*:)/u.test(note) &&
    !/\b(?:transcript|forwarded message|wrote:|said:)|[?？]\s*$/i.test(note) &&
    !/^(?:who|what|where|when|why|how|is|are|was|were|do|does|did|should|can|could|would|will you|find|prepare|add someone|remember something)\b/i.test(note);
}

// Only prefill an editable label. The owner chooses the record on the receipt.
export function encounterLabel(note: string) {
  return /^(?:Yesterday |Today )?(?:I )?(?:[Mm]et|[Ss]poke with|[Tt]alked to|[Ss]aw)\s+([\p{Lu}][\p{L}\p{M}'’-]*(?: [\p{Lu}][\p{L}\p{M}'’-]*){0,3})(?=[\s,.!]|$)/u.exec(note)?.[1] ?? "";
}

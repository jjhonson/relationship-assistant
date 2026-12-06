import { addPattern, expertiseRequest, integrationTerm, prepPattern, starterFor } from "./dialogue-intents";
import { hasMeetingIntroduction, isPersonName } from "./framed-meeting";
import { looksLikePastedConversation } from "./conversational-capture";
import { isNetworkQuestion } from "./network-query-intent";
import { reportsRoleAcceptance } from "./meeting-observations";

type Input = { photo?: boolean; file?: boolean; pasted?: boolean; privateNote?: boolean; awaitingName?: boolean; personQuestion?: boolean };

// Clipboard transport does not determine authorship. Repeat a bounded request
// only after excluding material markers. Unrecognized pasted text stays opaque.
export function dialogueInputLabel(text: string, input: Input = {}) {
  if (input.photo) return "Photo submitted";
  if (input.file) return "Text file submitted";
  if (hasMeetingIntroduction(text)) return "Meeting transcript submitted";
  if (looksLikePastedConversation(text)) return "Pasted material submitted";
  if (input.privateNote || /^my moment:/i.test(text)) return "Private moment submitted";

  const line = text.trim();
  const material = input.pasted ? "Pasted material submitted" : "Text submitted";
  if (line.length > 120 || /[\r\n@:"“”<>]|[!?].|[.!?]\s+\S/.test(line) || /\b(?:said|says|wrote|quoted|example|forwarded)\b/i.test(line)) return material;
  if (/^(?:yes|no|okay|ok|sure|thanks|thank you|never mind|only current roles)[.!]?$/i.test(line) ||
      (input.awaitingName && /^[\p{L}][\p{L}'’-]{0,45}$/u.test(line))) return line;
  if (starterFor(line) || reportsRoleAcceptance(line) || (input.awaitingName && isPersonName(line)) ||
      /^(?:skip|stop|no thanks|only leaders|just leaders|gmail)[.!]?$/i.test(line)) return line;
  const name = addPattern.exec(line)?.[1] ?? prepPattern.exec(line)?.[1];
  if (name && isPersonName(name)) return line;
  if (/^(?:which of (?:those|these)(?: people)? (?:live |are )?)?(?:near|within) [\p{L}\p{N} ,.-]{1,70}\??$/iu.test(line)) return line;
  if ((integrationTerm.test(line) && expertiseRequest.test(line)) || isNetworkQuestion(line)) return line;
  if (/^(?:what|when|how|who|where|does|is|did)\b/i.test(line) && line.endsWith("?") && (!input.pasted || input.personQuestion)) return line;
  return input.pasted ? material : "Text submitted";
}

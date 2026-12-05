import { addPattern, integrationTerm, prepPattern, starterFor } from "./dialogue-intents";
import { hasMeetingIntroduction, isPersonName } from "./framed-meeting";
import { looksLikePastedConversation } from "./conversational-capture";
import { reportsRoleAcceptance } from "./meeting-observations";

// The session can repeat a short, ordinary request. All other material gets
// a label: in particular never keep the body, filename, photo or private note.
export function dialogueInputLabel(text: string, input: {photo?:boolean; file?:boolean; pasted?:boolean; privateNote?:boolean} = {}) {
  if (input.photo) return "Photo submitted";
  if (hasMeetingIntroduction(text)) return "Meeting transcript submitted";
  if (input.file) return "Text file submitted";
  if (looksLikePastedConversation(text) || input.pasted) return "Pasted material submitted";
  if (input.privateNote || /^my moment:/i.test(text)) return "Private moment submitted";
  const line = text.trim();
  if (line.length > 120 || /[\r\n@:"“”<>]/.test(line) || /\b(?:said|says|wrote|quoted|example)\b/i.test(line)) return "Text submitted";
  if (starterFor(line) || reportsRoleAcceptance(line) || isPersonName(line) ||
      /^(?:skip|stop|no thanks|only leaders|just leaders|gmail)[.!]?$/i.test(line)) return line;
  const name = addPattern.exec(line)?.[1] ?? prepPattern.exec(line)?.[1];
  if (name && isPersonName(name)) return line;
  if (integrationTerm.test(line) && /^(?:who|find|do I know)\b/i.test(line)) return "Asked about acquisition-integration experience";
  if (/^(?:what|when|how|who|where|does|is|did)\b/i.test(line) && line.endsWith("?")) return line;
  return "Submitted a note";
}

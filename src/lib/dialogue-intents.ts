export const starters = ["Add someone", "Prepare for a conversation", "Find someone in my network", "Remember something"] as const;
export type Starter = typeof starters[number];
export type DialogueContext = { awaiting?: Starter; network?: "integration"; personId?: string; personLabel?: string; introductionSource?: string; offeredGmail?: boolean };
export const starterQuestions: Record<Starter, string> = {
  "Add someone": "What is their full name?",
  "Prepare for a conversation": "Who are you meeting?",
  "Find someone in my network": "What experience are you looking for? I can look for acquisition integration, saved employers or job titles.",
  "Remember something": "What would you like to remember? Start a private moment with “My moment:” or describe a person or conversation.",
};
export function starterFor(text: string) {
  return starters.find(label => label.toLowerCase() === text.trim().replace(/[.!]$/, "").toLowerCase());
}
export const prepPattern = /^(?:help me )?(?:prep|prepare)(?: me)? for (?:a |my |the )?(?:meeting|conversation|call)(?: with (.+?))?[.?!]?$/i;
export const addPattern = /^(?:add (?:someone named )?|create a (?:record|profile) for |I (?:plan to meet|have a meeting planned with) )(.+?)[.!]?$/i;
export const expertiseRequest = /^(?:who|find|do i know|i(?: am|'m|’m) looking for|a recruiter (?:seeks|needs)|i need)\b/i;
export const integrationTerm = /\b(?:post[- ](?:merger|acquisition) integration|(?:acquisition|merger)[- ]integration|integrat(?:ed|ing) (?:an? )?acqui(?:sition|red (?:business|team|company)))\b/i;

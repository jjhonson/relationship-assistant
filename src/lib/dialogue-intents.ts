export const starters = ["Add someone", "Prepare for a conversation", "Find someone in my network", "Remember something"] as const;
export type Starter = typeof starters[number];
export type DialogueContext = { household?: import("./household-clarification").HouseholdReview; awaiting?: Starter; network?: "integration" | "lookup"; search?: {query:string; currentOnly?:boolean; radius?:string; recentDays?:number; leadersOnly?:boolean}; personId?: string; personLabel?: string; introductionSource?: string; offeredGmail?: boolean };
export const starterQuestions: Record<Starter, string> = {
  "Add someone": "What is their full name?",
  "Prepare for a conversation": "Who are you meeting?",
  "Find someone in my network": "What experience are you looking for? Ask about a title, employer, project or interest.",
  "Remember something": "What would you like to remember? Tell me a personal observation in your own words, or introduce a conversation with its participant and date.",
};
export function starterFor(text: string) {
  const intent = text.trim().toLowerCase().replace(/[.!?]$/, "").replace(/^(?:please |help me |can you (?:help me )?|i(?: want| would like|['’]d like) to )/, "");
  if (/^(?:add|save) (?:someone(?: new)?|a (?:new )?(?:person|contact))$/.test(intent)) return "Add someone";
  if (/^(?:prepare|prep|get ready)(?: me)? for (?:my |a |the |an upcoming )?(?:next )?(?:chat|conversation|meeting|call)$/.test(intent)) return "Prepare for a conversation";
  if (/^(?:find|look for|search for) (?:someone|a person|a contact)(?: in my (?:network|contacts))?$/.test(intent) || intent === "search my network") return "Find someone in my network";
  if (/^(?:remember|save|record) (?:something|a (?:personal )?(?:note|memory|moment))$/.test(intent)) return "Remember something";
  return undefined;
}
export const prepPattern = /^(?:(?:can you |please )?(?:help me )?)?(?:prep|prepare|get ready)(?: me)? for (?:a |my |the )?(?:next )?(?:meeting|conversation|call|chat)(?: with (.+?))?[.?!]?$/i;
export const addPattern = /^(?:(?:please |I(?: want| would like|['’]d like) to )?add (?:someone named |a (?:new )?contact named )?|create a (?:record|profile) for |I (?:plan to meet|have a meeting planned with) )(.+?)[.!]?$/i;
export const personalNote = /^(?:(?:please |I(?: want| would like|[’']d like) to )?remember (?:that )?)(I(?:[’']|\s).+)$/i;
export const expertiseRequest = /^(?:(?:can you |please )?(?:help me )?)?(?:who|find|do i know|i(?: am|'m|’m) looking for|a recruiter (?:seeks|needs)|i need)\b/i;
export const integrationTerm = /\b(?:post[- ](?:merger|acquisition) integration|(?:acquisition|merger)[- ]integration|integrat(?:ed|ing) (?:an? )?acqui(?:sition|red (?:business|team|company)))\b/i;

// Strip a clarification only where the dialogue explicitly asked for a name.
export function clarifiedName(text:string) {
  return /^(?:I (?:meant|mean)|I was referring to) (.+?)[.!]?$/i.exec(text.trim())?.[1] ?? text.trim();
}

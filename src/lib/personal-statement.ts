export type Declaration = "objective" | "preference";
export type StatementDraft =
  | { mode: "declare"; kind: Declaration }
  | { mode: "revise"; id: string; description: string; version: string; planDay?: string };

export function statementPrompt(draft: StatementDraft) {
  if (draft.mode === "revise") return draft.planDay ? "Revise your upcoming plan" : "Revise your wording";
  return draft.kind === "objective" ? "What would you like to work toward?" : "How do you prefer to stay in touch?";
}

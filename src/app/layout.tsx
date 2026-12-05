import type { Metadata } from "next";
import WorkspaceNavigation from "./WorkspaceNavigation";
import "./globals.css";
import { getDatasetMode } from "../../scripts/dataset-profile.mjs";
import { listRelationships } from "@/lib/relationship-store";
import ConversationEntry from "./ConversationEntry";

// Mode is runtime configuration, not a label baked into the build.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Relationship Agent",
  description: "Remember what matters and find thoughtful reasons to connect.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const people = (await listRelationships()).map((person) => ({ id: person.id, label: person.personLabel }));
  const captureAvailable = Boolean(process.env.OPENAI_API_KEY);
  const datasetMode = getDatasetMode();
  const fictionalDevelopment = process.env.NODE_ENV === "development" && datasetMode === "fictional";
  const questionAvailable = captureAvailable || (fictionalDevelopment && (!process.env.RA_STORAGE_BACKEND || process.env.RA_STORAGE_BACKEND === "json"));
  const networkQuestionAvailable = fictionalDevelopment ||
    (process.env.NODE_ENV === "production" && datasetMode === "personal" && process.env.CODESPACES === "true");
  return (
    <html lang="en">
      <body>
        <a className="ra-skip-link" href="#main-content">Skip to content</a>
        <div className="ra-shell">
          <WorkspaceNavigation personal={datasetMode === "personal"} />
          <div className="ra-workspace">
            <main id="main-content" className="ra-content" tabIndex={-1}>
              <ConversationEntry people={people} captureAvailable={captureAvailable} questionAvailable={questionAvailable} networkQuestionAvailable={networkQuestionAvailable} />
              <div className="ra-route-content">{children}</div>
            </main>
            <footer className="ra-footer">
              <details className="text-xs leading-relaxed text-stone-500">
                <summary className="cursor-pointer hover:text-stone-800">Memory &amp; privacy</summary>
                <p className="mt-2 max-w-2xl">
                  Pasted conversations are reduced to sourced memory without saving the transcript.
                  Your own notes retain their wording; personal moments stay private.
                  A chosen photo is interpreted without retaining the image.
                  Text files are imported locally as text. PDF and Office files are not yet supported.
                  Questions about a relationship use saved context and do not update the record.
                  Nothing is sent to anyone automatically.
                </p>
              </details>
            </footer>
          </div>
        </div>
      </body>
    </html>
  );
}

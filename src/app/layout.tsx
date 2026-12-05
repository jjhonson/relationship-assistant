import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { getDatasetMode } from "../../scripts/dataset-profile.mjs";
import { listRelationships } from "@/lib/relationship-store";
import ConversationEntry from "./ConversationEntry";

// Mode is runtime configuration, not a label baked into the build.
export const dynamic = "force-dynamic";

export const viewport: Viewport = { interactiveWidget: "resizes-content" };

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
        <ConversationEntry personal={datasetMode === "personal"} people={people} captureAvailable={captureAvailable}
          questionAvailable={questionAvailable} networkQuestionAvailable={networkQuestionAvailable} footer={
            <footer className="ra-footer">
              {!captureAvailable && <p className="mb-2 text-xs text-stone-600">Offline tools · General AI and image interpretation are unavailable.</p>}
              <details className="text-xs leading-relaxed text-stone-500">
                <summary className="cursor-pointer hover:text-stone-800">Memory &amp; privacy</summary>
                <p className="mt-2 max-w-2xl">
                  Working conversations clear on reload or close. Pasted conversations are reduced to sourced memory without saving the transcript.
                  Your own notes retain their wording; personal moments stay private.
                  A chosen photo is interpreted without retaining the image.
                  Text files are imported locally as text. PDF and Office files are not yet supported.
                  Questions about a relationship use saved context and do not update the record.
                  Nothing is sent to anyone automatically.
                </p>
              </details>
              <details className="ra-development-tools">
                <summary>Development tools</summary>
                <nav aria-label="Development experiments" className="mt-3 flex flex-wrap gap-x-6 gap-y-2">
                  <Link href="/discover" className="ra-inline-link">Gmail discovery</Link>
                  <Link href="/pilot" className="ra-inline-link">Fictional pilot</Link>
                  <Link href="/real-pilot" className="ra-inline-link">Real-data pilot (not ready)</Link>
                  <Link href="/gmail" className="ra-inline-link">Gmail proof of concept</Link>
                </nav>
              </details>
            </footer>
          }>{children}</ConversationEntry>
      </body>
    </html>
  );
}

// Called inside the launcher's fresh archive. Refuse to reuse any storage.
import { mkdir, writeFile } from "node:fs/promises";
import { createServer } from "vite";

if (process.env.RA_RELEASE_PREVIEW !== "fictional" || process.env.RA_DATASET_MODE !== "fictional" ||
    process.env.RA_STORAGE_BACKEND !== "json") throw Error("Expected an isolated fictional preview");
await mkdir(".data", { mode: 0o700 });
const vite = await createServer({ configFile: false, appType: "custom",
  server: { middlewareMode: true, hmr: false, watch: null, ws: false } });
try {
  const { releasePreviewRecords } = await vite.ssrLoadModule("/fixtures/release-preview.ts");
  const relationships = process.env.RA_GRANOLA_IMPORT_FIXTURE==="selected-memory" ?
    (await vite.ssrLoadModule("/fixtures/selected-preview-records.ts")).selectedPreviewRecords() : releasePreviewRecords();
  const document = { version: 1, raDatasetPurpose: "fictional", relationships, captures: [], moments: [], connectionJourneys: [] };
  if (process.env.RA_RELATIONSHIP_DEPTH_FIXTURE === "yes") {
    const {relationshipDepthFixture} = await vite.ssrLoadModule("/fixtures/relationship-depth.ts");
    Object.assign(document,relationshipDepthFixture());
  }
  if (process.env.RA_CONNECTED_CONTEXT_FIXTURE === "yes" && process.env.RA_WORKSPACE_REVIEW_FIXTURE === "yes") {
    const {workspaceReviewFixture}=await vite.ssrLoadModule("/fixtures/workspace-review.ts");
    Object.assign(document,workspaceReviewFixture());
  } else if (process.env.RA_CONNECTED_CONTEXT_FIXTURE === "yes") {
    const { connectedContextFixture } = await vite.ssrLoadModule("/fixtures/connected-context.ts");
    Object.assign(document, connectedContextFixture());
  }
  if (process.env.RA_PEOPLE_MAP_FIXTURE === "yes") {
    const { peopleMapRecords } = await vite.ssrLoadModule("/fixtures/people-map.ts");
    document.relationships = peopleMapRecords();
  }
  await writeFile(".data/relationships.json", JSON.stringify(document), { mode: 0o600, flag: "wx" });
} finally {
  await vite.close();
}

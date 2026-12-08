import { afterEach, expect, it, vi } from "vitest";
import { runManualSubmission } from "./manual-submission-flight";

afterEach(() => vi.unstubAllEnvs());
it("keeps concurrent identical submission IDs in different configured owner datasets independent", async () => {
  vi.stubEnv("RA_DATASET_MODE","fictional");
  vi.stubEnv("RA_STORAGE_BACKEND","supabase");
  vi.stubEnv("RA_SUPABASE_URL","https://example.supabase.co");
  vi.stubEnv("RA_SUPABASE_SECRET_KEY","sb_secret_fixture");
  vi.stubEnv("RA_DB_OWNER_ID","aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa");
  const pending = Promise.withResolvers<{relationshipId:string;sourceId:string}>();
  const id = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
  const first = runManualSubmission(id,"same-input",() => pending.promise);
  vi.stubEnv("RA_DB_OWNER_ID","bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
  const other = {relationshipId:"other",sourceId:"its own receipt"};
  expect(await runManualSubmission(id,"same-input",async () => other)).toEqual(other);
  const original = {relationshipId:"original",sourceId:"original receipt"};
  pending.resolve(original);
  expect(await first).toEqual(original);
});

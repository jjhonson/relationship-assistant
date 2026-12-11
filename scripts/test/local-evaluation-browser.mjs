// Preload only in the disposable browser exercise. No provider transport.
import {readFileSync} from "node:fs";
import {join} from "node:path";
if (process.env.RA_PERSONAL_SUPABASE_URL !== "https://example.supabase.co" ||
    process.env.RA_PERSONAL_SUPABASE_SECRET_KEY !== "sb_secret_browser_fixture") throw Error("Expected synthetic profile");
const document = JSON.parse(readFileSync(join(process.cwd(),".data","fixture.json"),"utf8"));
const request = globalThis.fetch;
globalThis.fetch = async (input,init) => {
  const url = new URL(typeof input === "string" || input instanceof URL ? input : input.url);
  if (url.origin === "http://localhost:3001" || url.origin === "http://127.0.0.1:3001") return request(input,init);
  if (url.href !== "https://example.supabase.co/rest/v1/rpc/ra_store_read" || init?.method !== "POST" ||
      JSON.parse(init.body).p_owner_id !== "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb") throw Error("Outside fixture read");
  return Response.json({revision:12,document});
};

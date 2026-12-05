// Used only by the CLI/terminal regression in a disposable directory.
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
if (process.env.RA_SUPABASE_URL !== "https://fictional.supabase.co") throw Error("Fixture configuration required");
globalThis.fetch = async (url, init) => {
  if (url !== "https://fictional.supabase.co/rest/v1/rpc/ra_store_read" ||
      JSON.parse(init.body).p_owner_id !== process.env.RA_DB_OWNER_ID) throw Error("Unexpected fixture request");
  return Response.json({ revision: 5, document: { version: 1, relationships: [], fixture: "fictional remote" } });
};
// Make the fast-response window deterministic without changing TTY settings.
const write = process.stderr.write.bind(process.stderr);
process.stderr.write = (...args) => {
  const result = write(...args);
  if (String(args[0]).includes("(not echoed)")) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 75);
  return result;
};
if (process.env.RA_TEST_INTERRUPT_PUBLICATION) {
  fs.link = async () => { process.kill(process.pid, "SIGKILL"); };
  syncBuiltinESMExports();
}

if (process.env.RA_TEST_DAMAGE_TEMPORARY) {
  const open = fs.open;
  fs.open = async (path, ...args) => {
    if (path.endsWith("/archive") && typeof args[0] === "number") await fs.truncate(path, 12);
    return open(path, ...args);
  };
  syncBuiltinESMExports();
}

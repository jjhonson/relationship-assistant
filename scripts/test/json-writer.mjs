// Fictional process boundary for the storage regression. Pause after reading the old bytes.
import { createServer } from "vite";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { once } from "node:events";
import { resolve } from "node:path";

const [folder, description, pause] = process.argv.slice(2);
if (!process.send || process.env.RA_DATASET_MODE !== "fictional" || process.env.RA_STORAGE_BACKEND !== "json") {
  throw new Error("Requires the isolated fictional writer test");
}
const root = process.cwd();
const server = await createServer({ root, configFile: false, appType: "custom",
  resolve: { alias: { "server-only": resolve(root, "src/lib/test/noop-server-only.ts"), "@": resolve(root, "src") } },
  server: { middlewareMode: true, hmr: false, watch: null, ws: false } });
try {
  const store = await server.ssrLoadModule("/src/lib/relationship-store.ts");
  process.chdir(folder);
  const read = fs.readFile;
  fs.readFile = async function(path, ...args) {
    const data = await read(path, ...args);
    if (pause && path === resolve(folder, ".data/relationships.json")) {
      const resumed = once(process, "message");
      process.send("read");
      await resumed;
    }
    return data;
  };
  syncBuiltinESMExports();
  await store.savePersonalMoment({ description });
  process.send("saved");
} catch (error) {
  process.send({ error: error.message });
} finally {
  await server.close();
  process.disconnect();
}

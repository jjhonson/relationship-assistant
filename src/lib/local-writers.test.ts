import { fork } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("overlapping independent processes preserve the first save and allow a fresh retry", async () => {
  const folder = await mkdtemp(join(tmpdir(), "ra-fictional-writers-"));
  const file = join(folder, ".data/relationships.json");
  const worker = (note: string, pause = "") => fork("scripts/test/json-writer.mjs", [folder, note, pause], {
    execArgv: [], env: { PATH: process.env.PATH, NODE_ENV: "test", RA_STORAGE_BACKEND: "json", RA_DATASET_MODE: "fictional" },
  });
  await mkdir(join(folder, ".data"), { mode: 0o700 });
  await writeFile(file, JSON.stringify({version: 1, relationships: [], sentinel: "original"}));
  const first = worker("First fictional moment", "pause");
  try {
    expect((await once(first, "message"))[0]).toBe("read");
    const [other] = await once(worker("Second fictional moment"), "message");
    const finished = once(first, "message");
    first.send("resume");
    expect((await finished)[0]).toBe("saved");
    expect(other).toEqual({ error: expect.stringContaining("another writer") });
    expect((await once(worker("Second fictional moment"), "message"))[0]).toBe("saved");
    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({
      sentinel: "original", moments: [{ description: "First fictional moment" }, { description: "Second fictional moment" }],
    });
  } finally {
    if (first.connected) first.kill();
    await rm(folder, { recursive: true, force: true });
  }
}, 30_000);

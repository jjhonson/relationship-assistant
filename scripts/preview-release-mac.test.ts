import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const launcher = path.resolve("scripts/preview-release-mac.sh");
const remoteRunner = path.resolve("scripts/preview-release.sh");
const temp = mkdtempSync(path.join(tmpdir(), "fictional-launch-test-"));
const remote = path.join(temp, "repo");
const bin = path.join(temp, "bin");
const key = path.join(temp, "fixture-key");
let head: string;

beforeAll(() => {
  mkdirSync(bin);
  mkdirSync(path.join(remote, "scripts"), { recursive: true });
  copyFileSync(remoteRunner, path.join(remote, "scripts/preview-release.sh"));
  writeFileSync(key, "");
  writeFileSync(key + ".pub", "");
  const git = (...args: string[]) => execFileSync("git", args, { cwd: remote, encoding: "utf8" }).trim();
  git("init", "-q");
  git("add", ".");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "-c", "commit.gpgsign=false", "commit", "-qm", "fixture");
  head = git("rev-parse", "HEAD");

  const script = (name: string, code: string) => writeFileSync(path.join(bin, name),
    "#!/usr/bin/env bash\nset -eu\n" + code, { mode: 0o700 });
  script("gh", `
    case "$1 $2" in
      "codespace list") [[ "$3 $4" == "--repo jjhonson/relationship-assistant" ]]; printf '%s\\n' "$SPACES" ;;
      "codespace ports")
        if [[ -e "$STARTED" ]]; then echo "$AFTER"; else echo "$BEFORE"; fi ;;
      "codespace ssh")
        [[ "$3 $4 $5 $6 $7 $8 $9" == "-c private-space -- -i $RA_CODESPACE_SSH_KEY -o ForwardAgent=no" ]]
        if [[ "\${!#}" != true ]]; then
          [[ " $* " == *" -t -M -S "*" -o ControlPersist=no -o ExitOnForwardFailure=yes -L 127.0.0.1:3002:127.0.0.1:3002 "* ]]
          touch "$STARTED"
          cd "$FAKE_REMOTE"
          /bin/sh -c "\${!#}"
        fi ;;
      *) exit 42 ;;
    esac`);
  // Only the remote commands may invoke Node/npm, and only with the fictional profile.
  const checkProfile = `
    [[ "$RA_RELEASE_PREVIEW/$RA_DATASET_MODE/$RA_STORAGE_BACKEND" == fictional/fictional/json ]]
    [[ -z "\${OPENAI_API_KEY:-}\${RA_PERSONAL_DATA_ENABLED:-}\${GH_TOKEN:-}" ]]
    [[ "$HOME" == "\${TMPDIR%/tmp}/home" ]]
    [[ "$PWD" == "\${TMPDIR%/tmp}/app" ]]
  `;
  script("node", checkProfile + `
    case "$1" in
      -p) if [[ "$2" == *process.platform* ]]; then echo linux-x64; else echo 22; fi ;;
      -e) ;;
      scripts/seed-release-preview.mjs) echo "Seeded $PWD" ;;
      scripts/serve-release-preview.mjs)
        [[ "$2" == /relationships || "$2" == / ]]
        echo "Fictional preview ready $2" ;;
      *) exit 43 ;;
    esac`);
  script("npm", checkProfile + `
    if [[ " $* " == *" install "* ]]; then
      [[ " $* " == *" --prefix \${TMPDIR%/tmp}/runtime "* ]]
      [[ " $* " == *" node-linux-x64@24.14.0 "* ]]
      mkdir -p "\${TMPDIR%/tmp}/runtime/node_modules/.bin"
      ln -s "$(command -v node)" "\${TMPDIR%/tmp}/runtime/node_modules/.bin/node"
      echo "Temporary Node install"
    else
      [[ "\${!#}" == ci && "$PATH" == "\${TMPDIR%/tmp}/runtime/node_modules/.bin:"* ]]
    fi`);
});

afterAll(() => rmSync(temp, { recursive: true, force: true }));

function launch(overrides: Record<string, string | undefined> = {}, revision = head, mode = "full") {
  const started = path.join(mkdtempSync(path.join(temp, "run-")), "started");
  const result = spawnSync("bash", [launcher, revision, mode], { cwd: temp, encoding: "utf8", env: {
    NODE_ENV: "test", PATH: bin + ":" + process.env.PATH, HOME: temp, RA_CODESPACE_SSH_KEY: key,
    GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "url.file://" + remote + ".insteadOf",
    GIT_CONFIG_VALUE_0: "https://github.com/jjhonson/relationship-assistant.git",
    SPACES: "private-space", BEFORE: "absent", AFTER: "private", STARTED: started, FAKE_REMOTE: remote,
    OPENAI_API_KEY: "fictional-sentinel", RA_PERSONAL_DATA_ENABLED: "yes", GH_TOKEN: "fictional-sentinel", ...overrides,
  } });
  return { ...result, started: existsSync(started) };
}

describe("private Codespace preview from the Mac", () => {
  it("forwards loopback, fetches the requested commit and removes its isolated runtime", () => {
    const run = launch({ SPACES: "spare-space\nprivate-space", RA_CODESPACE: "private-space" });
    expect(run.stderr).toBe("");
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("Temporary Node install");
    expect(run.stdout).toContain("Fictional release " + head);
    expect(run.stdout).toContain("Open http://127.0.0.1:3002/relationships");
    const archive = /Seeded (.+)\/ra-release\.[^/]+\/app/.exec(run.stdout);
    expect(archive).toBeTruthy();
    expect(existsSync(archive![1])).toBe(false);
  });

  it("opens the connected experience at Home after verifying the private tunnel and exact commit",()=>{
    const run=launch({},head,"connected-context");
    expect(run.status).toBe(0);
    expect(run.stdout).toContain("Fictional release "+head);
    expect(run.stdout).toContain("Fictional preview ready /");
    expect(run.stdout).toContain("On Home, choose Remember something and type a short plan.");
    expect(launch({AFTER:"unsafe"},head,"connected-context").status).not.toBe(0);
  });

  it.each([
    { SPACES: "" }, { SPACES: "first\nsecond" }, { RA_CODESPACE: "another-repo" },
    { RA_CODESPACE_SSH_KEY: key + "-missing" }, { BEFORE: "unsafe" }, { BEFORE: "" },
  ])("stops before starting the remote preview for %j", (overrides) => {
    const run = launch(overrides);
    expect(run.status).not.toBe(0);
    expect(run.started).toBe(false);
  });

  it("fails closed if privacy changes while the preview starts", () => {
    const run = launch({ AFTER: "unsafe" });
    expect(run.status).not.toBe(0);
    expect(run.stderr).toContain("after startup");
    expect(run.stdout).not.toContain("Open http");
  });

  it.each(["main", "0".repeat(40)])("refuses a missing or unpinned revision %s", (revision) => {
    const run = launch({}, revision);
    expect(run.status).not.toBe(0);
    expect(run.stdout).not.toContain("Temporary Node install");
  });
});

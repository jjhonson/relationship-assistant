import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, readFileSync, chmodSync, existsSync, symlinkSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const scripts = path.resolve(__dirname, "../../scripts");
let tmp: string;
let bin: string;
const linux = process.platform === "linux";
const linuxIt = linux ? it : it.skip;
const linuxDescribe = linux ? describe : describe.skip;

function fakeGh(listOutput: string) {
  const file = path.join(bin, "gh");
  writeFileSync(
    file,
    `#!/usr/bin/env bash
echo "$@" >> "${tmp}/gh.log"
if [ "$1" != "codespace" ]; then echo "unsupported gh command: $*" >&2; exit 97; fi
if [ -n "\${RA_FAKE_GH_DELAY:-}" ]; then sleep "$RA_FAKE_GH_DELAY"; fi
case "$2" in
  list) printf '%b' '${listOutput}' ;;
  ssh)
    if [ "$3" != "-c" ] || [ "$5" != "--" ]; then echo "invalid ssh invocation: $*" >&2; exit 98; fi
    if [ "$6" = "true" ]; then exit 0; fi
    if [ "$6" = "bash" ] && [ "$7" = "-s" ] && [ "$8" = "--" ] &&
       [ "\${RA_FAKE_GH_DIAGNOSTIC_MODE:-}" != "" ] && [ "\${9:-}" = "start" ]; then
      if [ "$RA_FAKE_GH_DIAGNOSTIC_MODE" = "valid" ]; then
        printf '%s\\n' 'RA_DIAG v=1 code=member_cwd_mismatch pid=321 member_pid=322 state=S record=match session=match group=match start=unknown cwd=mismatch owner=unknown port=unknown command=unknown enumeration=unknown'
        printf '%s\\n' 'RA_DIAG v=1 code=member_cwd_mismatch pid=321 member_pid=322 state=S owner=SECRET_COMMAND_AND_ENV'
      else
        printf '%s\\n' 'RA_DIAG v=1 code=SECRET pid=321 command=SECRET_COMMAND_AND_ENV'
      fi
      exit 1
    fi
    if [ "$6" = "bash" ] && [ "$7" = "-s" ] && [ "$8" = "--" ]; then
      if [ "\${RA_FAKE_GH_REMOTE_STUB:-0}" = "1" ]; then
        [ "\${9:-}" = "start" ] && echo "RA_STATUS=started"
        exit 0
      fi
      shift 5; exec "$@"
    fi
    echo "unsupported ssh command: $*" >&2; exit 99
    ;;
  ports)
    if [ "$3" = "-c" ]; then
      printf '%s\\n' "\${RA_FAKE_GH_PORT_VISIBILITY:-private}"
      exit 0
    fi
    if [ -n "\${RA_FAKE_GH_COLLISION_FILE:-}" ]; then
      cp "$RA_FAKE_GH_COLLISION_FILE" "$RA_STATE_DIR/forward-cs-one.meta"
    fi
    if [ -n "\${RA_FAKE_GH_LAUNCHED_PID_FILE:-}" ]; then
      printf '%s\\n' "$$" > "$RA_FAKE_GH_LAUNCHED_PID_FILE"
    fi
    if [ "\${RA_FAKE_GH_HTTP_SERVER:-0}" = "1" ]; then
      exec node -e 'process.title=process.env.RA_FAKE_GH_TITLE; require("http").createServer((q,r)=>r.end("ok")).listen(Number(process.env.RA_TEST_PORT))'
    fi
    if [ "\${RA_FAKE_GH_TERM_RESIST:-0}" = "1" ]; then
      exec node -e 'process.title=process.env.RA_FAKE_GH_TITLE; process.on("SIGTERM",()=>{}); setInterval(()=>{},1000)'
    fi
    trap 'kill "$child" 2>/dev/null; wait "$child" 2>/dev/null; exit 0' TERM INT
    sleep 60 & child=$!; wait "$child"
    ;;
  stop) exit 0 ;;
  *) echo "unsupported gh codespace subcommand: $2" >&2; exit 97 ;;
esac
`,
  );
  chmodSync(file, 0o755);
}

function run(script: string, args: string[], extraEnv: Record<string, string> = {}) {
  return spawnSync("bash", [path.join(scripts, script), ...args], {
    encoding: "utf8",
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      RA_CODESPACE: "",
      RA_REPO: "jjhonson/relationship-assistant",
      RA_PORT: "3000",
      RA_REMOTE_DIR: "/workspaces/relationship-assistant",
      RA_DRY_RUN: "0",
      RA_STATE_DIR: path.join(tmp, "state"),
      ...extraEnv,
    },
  });
}

function runAsync(script: string, args: string[], extraEnv: Record<string, string> = {}) {
  const child = spawn("bash", [path.join(scripts, script), ...args], {
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH}`,
      RA_CODESPACE: "",
      RA_REPO: "jjhonson/relationship-assistant",
      RA_PORT: "3000",
      RA_REMOTE_DIR: "/workspaces/relationship-assistant",
      RA_DRY_RUN: "0",
      RA_STATE_DIR: path.join(tmp, "state"),
      ...extraEnv,
    },
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
  child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
  const done = new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
    child.on("close", (status) => resolve({ status, stdout, stderr }));
  });
  return { child, done };
}

async function waitFor(predicate: () => boolean) {
  for (let i = 0; i < 100; i += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error("timed out waiting for condition");
}

const ghCalls = () => (existsSync(`${tmp}/gh.log`) ? readFileSync(`${tmp}/gh.log`, "utf8") : "");

beforeEach(() => {
  tmp = mkdtempSync(path.join(tmpdir(), "ra-dev-"));
  bin = path.join(tmp, "bin");
  mkdirSync(bin);
});
afterEach(() => rmSync(tmp, { recursive: true, force: true }));

describe("dev-start / dev-stop (dry run)", () => {
  it("starts a stopped Codespace and forwards without side effects in dry-run", () => {
    fakeGh("cs-one\\tShutdown\\n");
    const r = run("dev-start.sh", ["--dry-run"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("[dry-run] gh codespace ssh -c cs-one -- true");
    expect(r.stdout).toContain("[dry-run] gh codespace ports forward 3000:3000 -c cs-one");
    expect(ghCalls()).not.toContain("codespace start");
    expect(ghCalls()).not.toContain("ports");
    expect(existsSync(path.join(tmp, "state"))).toBe(false);
    const unsupported = spawnSync(path.join(bin, "gh"), ["codespace", "start", "-c", "cs-one"], { encoding: "utf8" });
    expect(unsupported.status).toBe(97);
    expect(unsupported.stderr).toContain("unsupported gh codespace subcommand");
  });

  it("personal dry-run uses the separate loopback port and managed runtime", () => {
    fakeGh("cs-one\\tShutdown\\n");
    const result = run("dev-start.sh", ["--personal", "--dry-run"]);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toContain("personal < remote-dev.sh");
    expect(result.stdout).toContain("gh codespace ports forward 3000:3001 -c cs-one");
    expect(result.stdout).toContain("open http://localhost:3001");
    // A dry run does not actually wake the Codespace, so stop must be a no-op.
    const stopped = run("dev-stop.sh", ["--personal", "--dry-run"]);
    expect(stopped.status).toBe(0);
    expect(stopped.stdout).toContain("Not running (Shutdown)");
    expect(stopped.stdout).not.toContain("gh codespace stop");
    fakeGh("cs-one\\tAvailable\\n");
    const running = run("dev-stop.sh", ["--personal", "--dry-run"]);
    expect(running.status).toBe(0);
    expect(running.stdout).toContain("gh codespace stop -c cs-one");
    expect(ghCalls()).not.toContain("ports");
    expect(existsSync(path.join(tmp, "state"))).toBe(false);
  });

  it("preserves the personal Stop mode across SSH when no run ID is needed", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const stopped = run("dev-stop.sh", ["--personal"], { RA_FAKE_GH_REMOTE_STUB: "1" });
    expect(stopped.status, stopped.stderr).toBe(0);
    // fakeGh logs the flattened command, matching the SSH transport boundary.
    expect(ghCalls()).toContain("-- bash -s -- stop /workspaces/relationship-assistant 3000 0 no-run-id personal");
    expect(stopped.stdout).toContain("Done.");
  });

  it("refuses personal startup before launching anything if port visibility is unsafe", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const lsof = path.join(bin, "lsof");
    writeFileSync(lsof, "#!/usr/bin/env bash\nexit 0\n"); chmodSync(lsof, 0o755);
    const result = run("dev-start.sh", ["--personal"], { RA_FAKE_GH_PORT_VISIBILITY: "unsafe" });
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("verify private port 3000");
    expect(ghCalls()).not.toContain("-- bash -s -- start");
    expect(ghCalls()).not.toContain("ports forward");
    expect(ghCalls()).not.toContain("codespace stop");
  });

  it("writes only validated remote diagnostics to a private report before cleanup", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const result = run("dev-start.sh", [], { RA_FAKE_GH_DIAGNOSTIC_MODE: "valid" });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("Remote ownership diagnostic:");
    expect(result.stdout).not.toContain("SECRET_COMMAND_AND_ENV");
    expect(result.stdout).not.toContain("RA_DIAG ");
    const reportPath = result.stdout.match(/Remote ownership diagnostic: (.+)/)?.[1];
    expect(reportPath).toBeTruthy();
    expect(path.dirname(reportPath!)).toBe(path.join(tmp, "state"));
    expect(readFileSync(reportPath!, "utf8")).toBe(
      "RA_DIAG v=1 code=member_cwd_mismatch pid=321 member_pid=322 state=S record=match session=match group=match start=unknown cwd=mismatch owner=unknown port=unknown command=unknown enumeration=unknown\n",
    );
    expect(statSync(reportPath!).mode & 0o777).toBe(0o600);
    expect(statSync(reportPath!).size).toBeLessThanOrEqual(1024);
    expect(ghCalls()).toContain("ssh -c cs-one -- bash -s -- stop-start");
    expect(existsSync(path.join(tmp, "state/lifecycle.lock"))).toBe(false);
  });

  it("reports unavailable capture without saving unallowlisted output", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const result = run("dev-start.sh", [], { RA_FAKE_GH_DIAGNOSTIC_MODE: "invalid" });
    expect(result.status).not.toBe(0);
    expect(result.stdout).toContain("remote diagnostic capture unavailable");
    expect(result.stdout).not.toContain("SECRET_COMMAND_AND_ENV");
    expect(result.stdout).not.toContain("RA_DIAG ");
    expect(readdirSync(path.join(tmp, "state")).some((entry) => entry.includes("diagnostic"))).toBe(false);
    expect(ghCalls()).toContain("ssh -c cs-one -- bash -s -- stop-start");
    expect(existsSync(path.join(tmp, "state/lifecycle.lock"))).toBe(false);
  });

  it("shows only verified process recovery instructions in stop help", () => {
    const help = run("dev-stop.sh", ["--help"]);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("scripts/dev-stop.sh --name NAME --force");
    expect(help.stdout).toContain("do not signal a PID copied from a record");
    expect(help.stdout).not.toContain('kill "$(sed');
    expect(help.stdout).not.toContain("kill -TERM");
  });

  it("does not start an already running Codespace", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const r = run("dev-start.sh", ["--dry-run"]);
    expect(r.stdout).toContain("already running");
    expect(r.stdout).not.toContain("-- true");
  });

  it("refuses to guess between multiple Codespaces, accepts an explicit name", () => {
    fakeGh("a\\tAvailable\\nb\\tShutdown\\n");
    const r = run("dev-start.sh", ["--dry-run"]);
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("multiple Codespaces");
    const ok = run("dev-start.sh", ["--dry-run", "--name", "b"]);
    expect(ok.status).toBe(0);
    expect(ok.stdout).toContain("ssh -c b -- true");
  });

  it("fails safely for an unknown name or no Codespace", () => {
    fakeGh("a\\tAvailable\\n");
    expect(run("dev-start.sh", ["--dry-run", "--name", "zzz"]).stderr).toContain("not found");
    fakeGh("");
    expect(run("dev-start.sh", ["--dry-run"]).stderr).toContain("no Codespace found");
  });

  it("dry-run start and stop preserve mismatched forward metadata and do not create state", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const state = path.join(tmp, "state");
    mkdirSync(state);
    const metadata = path.join(state, "forward-cs-one.meta");
    const original = "pid=123\nstart=old\ncodespace=cs-one\nport=3000\n";
    writeFileSync(metadata, original);

    const unusedState = path.join(tmp, "unused-state");
    expect(run("dev-start.sh", ["--dry-run"], { RA_PORT: "3001", RA_STATE_DIR: unusedState }).status).toBe(0);
    expect(readFileSync(metadata, "utf8")).toBe(original);
    expect(run("dev-stop.sh", ["--dry-run"], { RA_PORT: "3001", RA_STATE_DIR: unusedState }).status).toBe(0);
    expect(readFileSync(metadata, "utf8")).toBe(original);
    expect(existsSync(unusedState)).toBe(false);
  });

  linuxIt("cleans up a Codespace it woke when the remote server fails before forwarding", () => {
    fakeGh("cs-one\\tShutdown\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(path.join(work, "node_modules"), { recursive: true });
    writeFileSync(path.join(bin, "npm"), "#!/usr/bin/env bash\nexit 1\n");
    chmodSync(path.join(bin, "npm"), 0o755);
    const state = path.join(tmp, "state");
    const pidFile = path.join(tmp, "remote.pid");
    const port = String(45000 + (process.pid % 1000));

    const result = run("dev-start.sh", [], {
      RA_STATE_DIR: state,
      RA_REMOTE_DIR: work,
      RA_PORT: port,
      RA_REMOTE_SHELL_FLAGS: "-c",
      RA_PID_FILE: pidFile,
      RA_LOG_FILE: path.join(tmp, "remote.log"),
    });

    expect(result.status).not.toBe(0);
    expect(ghCalls()).toContain("codespace ssh -c cs-one -- true");
    expect(ghCalls()).toContain("codespace stop -c cs-one");
    expect(ghCalls()).not.toContain("codespace ports forward");
    expect(existsSync(pidFile)).toBe(false);
    expect(existsSync(path.join(state, "forward-cs-one.meta"))).toBe(false);
  });

  function writeForwardMeta(pid: number, fields: Record<string, string> = {}) {
    const start = spawnSync("ps", ["-p", String(pid), "-o", "lstart="], { encoding: "utf8" }).stdout.trim();
    const m = { pid: String(pid), start, codespace: "cs-one", port: "3000", run_id: "test-run", ...fields };
    mkdirSync(path.join(tmp, "state"), { recursive: true });
    writeFileSync(path.join(tmp, "state/forward-cs-one.meta"), Object.entries(m).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
  }
  function fakeForward(args = "codespace ports forward 3000:3000 -c cs-one", extraEnv: Record<string, string> = {}) {
    return spawn(path.join(bin, "gh"), args.split(" "), {
      env: { ...process.env, RA_FORWARD_OWNER: "test-run", ...extraEnv },
    });
  }
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const live = (pid: number) => {
    const state = spawnSync("ps", ["-p", String(pid), "-o", "stat="], { encoding: "utf8" }).stdout.trim();
    return state !== "" && !/^[ZX]/.test(state);
  };

  linuxIt("does not erase or signal another run's forward record during failed startup cleanup", () => {
    fakeGh("cs-one\\tShutdown\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(path.join(work, "node_modules"), { recursive: true });
    writeFileSync(path.join(bin, "npm"), "#!/usr/bin/env bash\nexit 1\n");
    chmodSync(path.join(bin, "npm"), 0o755);
    const fwd = fakeForward();
    try {
      writeForwardMeta(fwd.pid!);
      const metadata = path.join(tmp, "state/forward-cs-one.meta");
      const original = readFileSync(metadata, "utf8");
      const result = run("dev-start.sh", [], {
        RA_REMOTE_DIR: work,
        RA_PID_FILE: path.join(tmp, "remote.pid"),
        RA_REMOTE_SHELL_FLAGS: "-c",
      });
      expect(result.status).not.toBe(0);
      expect(readFileSync(metadata, "utf8")).toBe(original);
      expect(alive(fwd.pid!)).toBe(true);
    } finally {
      fwd.kill();
    }
  }, 20000);

  it("does not signal a recorded pid that is not a gh port forward", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const sleeper = spawn("sleep", ["30"]);
    try {
      writeForwardMeta(sleeper.pid!);
      const r = run("dev-stop.sh", ["--dry-run"]);
      expect(r.stdout).not.toContain("Closing port forward");
      expect(r.stdout).toContain("left untouched");
      expect(alive(sleeper.pid!)).toBe(true);
    } finally {
      sleeper.kill();
    }
  });

  it("recognises its own forward, but not after PID reuse, or for another port/Codespace", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const fwd = fakeForward();
    try {
      writeForwardMeta(fwd.pid!);
      expect(run("dev-stop.sh", ["--dry-run"]).stdout).toContain("Closing port forward");
      writeForwardMeta(fwd.pid!, { start: "Mon Jan  1 00:00:00 2001" });
      expect(run("dev-stop.sh", ["--dry-run"]).stdout).not.toContain("Closing port forward");
      writeForwardMeta(fwd.pid!, { run_id: "different-run" });
      expect(run("dev-stop.sh", ["--dry-run"]).stdout).not.toContain("Closing port forward");
      writeForwardMeta(fwd.pid!, { port: "3001" });
      expect(run("dev-stop.sh", ["--dry-run"]).stdout).not.toContain("Closing port forward");
      writeForwardMeta(fwd.pid!, { codespace: "other" });
      expect(run("dev-stop.sh", ["--dry-run"]).stdout).not.toContain("Closing port forward");
      expect(alive(fwd.pid!)).toBe(true);
    } finally {
      fwd.kill();
    }
  });

  linuxIt("removes unchanged scoped metadata for an exited forward without signalling a reused PID", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(work);
    const sleeper = spawn("sleep", ["30"]);
    try {
      writeForwardMeta(sleeper.pid!, { start: "Mon Jan  1 00:00:00 2001" });
      const metadata = path.join(tmp, "state/forward-cs-one.meta");
      const original = readFileSync(metadata, "utf8");
      const result = run("dev-stop.sh", [], {
        RA_REMOTE_DIR: work,
        RA_PID_FILE: path.join(tmp, "remote.pid"),
        RA_REMOTE_SHELL_FLAGS: "-c",
      });
      expect(result.status).toBe(0);
      expect(result.stdout).toContain("definitively exited");
      expect(existsSync(metadata)).toBe(false);
      expect(alive(sleeper.pid!)).toBe(true);

      writeFileSync(metadata, original);
      const dryRun = run("dev-stop.sh", ["--dry-run"], {
        RA_REMOTE_DIR: work,
        RA_PID_FILE: path.join(tmp, "remote.pid"),
        RA_REMOTE_SHELL_FLAGS: "-c",
      });
      expect(dryRun.status).toBe(0);
      expect(readFileSync(metadata, "utf8")).toBe(original);
    } finally {
      sleeper.kill();
    }
  });

  it("recovers a stale scoped forward record during normal start and then stops the new forward", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const port = String(47500 + (process.pid % 400));
    const state = path.join(tmp, "state");
    mkdirSync(state);
    const metadata = path.join(state, "forward-cs-one.meta");
    writeFileSync(metadata, `pid=99999999\nstart=Mon Jan  1 00:00:00 2001\ncodespace=cs-one\nport=${port}\nrun_id=old-run\n`);
    writeFileSync(path.join(bin, "curl"), "#!/usr/bin/env bash\necho 200\n");
    chmodSync(path.join(bin, "curl"), 0o755);
    const work = path.join(tmp, "remote");
    mkdirSync(work);
    const pidFile = path.join(tmp, "remote.pid");
    const env = {
      RA_PORT: port,
      RA_REMOTE_DIR: work,
      RA_PID_FILE: pidFile,
      RA_REMOTE_SHELL_FLAGS: "-c",
      RA_FAKE_GH_REMOTE_STUB: "1",
    };

    const start = run("dev-start.sh", [], env);
    expect(start.status, `${start.stdout}\n${start.stderr}`).toBe(0);
    expect(start.stdout).toContain("definitively exited");
    expect(readFileSync(metadata, "utf8")).toContain(`port=${port}\n`);
    expect(run("dev-stop.sh", [], env).status).toBe(0);
    expect(existsSync(metadata)).toBe(false);
  }, 20000);

  linuxIt("preserves a live process record whose command or owner does not match", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(work);
    const sleeper = spawn("sleep", ["30"]);
    try {
      writeForwardMeta(sleeper.pid!);
      const metadata = path.join(tmp, "state/forward-cs-one.meta");
      const original = readFileSync(metadata, "utf8");
      const result = run("dev-stop.sh", [], {
        RA_REMOTE_DIR: work,
        RA_PID_FILE: path.join(tmp, "remote.pid"),
        RA_REMOTE_SHELL_FLAGS: "-c",
      });
      expect(result.status).not.toBe(0);
      expect(result.stdout).toContain("not signalling it");
      expect(readFileSync(metadata, "utf8")).toBe(original);
      expect(alive(sleeper.pid!)).toBe(true);
    } finally {
      sleeper.kill();
    }
  });

  it("personal host start opens only its verified tunnel; restart reuses or replaces stale connections", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(work);
    const port = String(48100 + (process.pid % 400));
    const state = path.join(tmp, "state");
    mkdirSync(state);
    const personalMeta = path.join(state, "personal-forward-cs-one.meta");
    const devMeta = path.join(state, "forward-cs-one.meta");
    writeFileSync(devMeta, "unrelated fictional metadata\n");
    writeFileSync(personalMeta, "pid=99999999\nstart=Mon Jan  1 00:00:00 2001\ncodespace=cs-one\nport=3000\nrun_id=personal-stale\n");
    writeFileSync(path.join(bin, "lsof"), `#!/usr/bin/env bash\nsed -n 's/^pid=/p/p' "${personalMeta}"\n`);
    writeFileSync(path.join(bin, "curl"), "#!/usr/bin/env bash\nprintf '200'\n");
    writeFileSync(path.join(bin, "open"), `#!/usr/bin/env bash\nprintf '%s\\n' "$1" >>"${tmp}/opened"\n`);
    for (const name of ["lsof", "curl", "open"]) chmodSync(path.join(bin, name), 0o755);
    const env = { RA_REMOTE_DIR: work, RA_PERSONAL_LOCAL_PORT: port,
      RA_FAKE_GH_REMOTE_STUB: "1", RA_PID_FILE: path.join(tmp, "remote.pid") };
    try {
      const first = run("dev-start.sh", ["--personal"], env);
      expect(first.status, first.stdout + first.stderr).toBe(0);
      expect(first.stdout).toContain("definitively exited");
      expect(first.stdout).toContain("Personal alpha ready");
      expect(ghCalls()).toContain("ports forward 3000:" + port);
      expect(readFileSync(path.join(tmp, "opened"), "utf8")).toContain("http://localhost:" + port);
      const firstRecord = readFileSync(personalMeta, "utf8");
      const repeat = run("dev-start.sh", ["--personal"], env);
      expect(repeat.status, repeat.stdout + repeat.stderr).toBe(0);
      expect(repeat.stdout).toContain("Port forward already running");
      expect(readFileSync(personalMeta, "utf8")).toBe(firstRecord);
      expect(run("dev-stop.sh", ["--personal"], env).status).toBe(0);
      expect(existsSync(personalMeta)).toBe(false);
      expect(readFileSync(devMeta, "utf8")).toBe("unrelated fictional metadata\n");
      expect(ghCalls()).toContain("codespace stop -c cs-one");
    } finally {
      if (existsSync(personalMeta)) {
        const pid = Number(readFileSync(personalMeta, "utf8").match(/^pid=(\d+)$/m)?.[1]);
        if (pid > 0 && pid !== 99999999) { try { process.kill(pid, "SIGTERM"); } catch { /* gone */ } }
      }
    }
  }, 30000);

  it("cleans up its unrecorded forward after a metadata link collision", async () => {
    fakeGh("cs-one\\tAvailable\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(work);
    const port = String(47000 + (process.pid % 500));
    const state = path.join(tmp, "state");
    const title = `gh codespace ports forward ${port}:${port} -c cs-one`;
    const existing = fakeForward(`codespace ports forward ${port}:${port} -c cs-one`, {
      RA_FAKE_GH_TERM_RESIST: "1",
      RA_FAKE_GH_TITLE: title,
    });
    const collision = path.join(tmp, "collision.meta");
    const startedPidFile = path.join(tmp, "new-forward.pid");
    const remotePidFile = path.join(tmp, "remote.pid");
    try {
      writeForwardMeta(existing.pid!, { port });
      const metadata = path.join(state, "forward-cs-one.meta");
      const original = readFileSync(metadata, "utf8");
      writeFileSync(collision, original);
      rmSync(metadata);
      const result = run("dev-start.sh", [], {
        RA_PORT: port,
        RA_REMOTE_DIR: work,
        RA_PID_FILE: remotePidFile,
        RA_REMOTE_SHELL_FLAGS: "-c",
        RA_FAKE_GH_REMOTE_STUB: "1",
        RA_FAKE_GH_COLLISION_FILE: collision,
        RA_FAKE_GH_HTTP_SERVER: "1",
        RA_FAKE_GH_TITLE: title,
        RA_FAKE_GH_LAUNCHED_PID_FILE: startedPidFile,
        RA_TEST_PORT: port,
      });
      const launched = Number(readFileSync(startedPidFile, "utf8").trim());
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("could not be recorded and verified");
      expect(readFileSync(metadata, "utf8")).toBe(original);
      expect(live(launched)).toBe(false);
      expect(alive(existing.pid!)).toBe(true);
    } finally {
      try { process.kill(existing.pid!, "SIGKILL"); } catch { /* already gone */ }
    }
  }, 20000);

  it("waits for a delayed forwarding launcher and cleans it up when interrupted", async () => {
    fakeGh("cs-one\\tAvailable\\n");
    const port = String(46500 + (process.pid % 400));
    const state = path.join(tmp, "state");
    const gate = path.join(tmp, "forward-gate");
    const ready = path.join(tmp, "forward-ready");
    const launcherPidFile = path.join(tmp, "forward-launcher.pid");
    const realEnv = spawnSync("which", ["env"], { encoding: "utf8" }).stdout.trim();
    writeFileSync(
      path.join(bin, "env"),
      `#!/usr/bin/env bash
printf '%s\\n' "$$" > "$RA_TEST_LAUNCHER_PID_FILE"
: > "$RA_TEST_LAUNCHER_READY"
while [ ! -e "$RA_TEST_LAUNCHER_GATE" ]; do sleep 0.02; done
exec "${realEnv}" "$@"
`,
    );
    chmodSync(path.join(bin, "env"), 0o755);
    const launch = runAsync("dev-start.sh", [], {
      RA_PORT: port,
      RA_FAKE_GH_REMOTE_STUB: "1",
      RA_TEST_LAUNCHER_GATE: gate,
      RA_TEST_LAUNCHER_READY: ready,
      RA_TEST_LAUNCHER_PID_FILE: launcherPidFile,
    });
    let launcherPid = 0;
    try {
      await waitFor(() => existsSync(ready));
      launcherPid = Number(readFileSync(launcherPidFile, "utf8").trim());
      expect(launcherPid).toBeGreaterThan(0);
      expect(launch.child.exitCode).toBeNull();
      expect(existsSync(path.join(state, "forward-cs-one.meta"))).toBe(false);

      launch.child.kill("SIGTERM");
      const result = await launch.done;
      expect(result.status).not.toBe(0);
      expect(live(launcherPid)).toBe(false);
      expect(existsSync(path.join(state, "forward-cs-one.meta"))).toBe(false);
    } finally {
      writeFileSync(gate, "");
      if (launcherPid > 0 && live(launcherPid)) {
        try { process.kill(launcherPid, "SIGKILL"); } catch { /* already gone */ }
      }
      if (launch.child.exitCode === null) launch.child.kill("SIGKILL");
    }
  }, 20000);

  it("records the forward only after a delayed launcher becomes gh", async () => {
    fakeGh("cs-one\\tAvailable\\n");
    const port = String(46900 + (process.pid % 400));
    const state = path.join(tmp, "state");
    const gate = path.join(tmp, "forward-ready-gate");
    const ready = path.join(tmp, "forward-ready-marker");
    const launcherPidFile = path.join(tmp, "forward-ready-pid");
    const realEnv = spawnSync("which", ["env"], { encoding: "utf8" }).stdout.trim();
    const title = `gh codespace ports forward ${port}:${port} -c cs-one`;
    writeFileSync(
      path.join(bin, "env"),
      `#!/usr/bin/env bash
printf '%s\\n' "$$" > "$RA_TEST_LAUNCHER_PID_FILE"
: > "$RA_TEST_LAUNCHER_READY"
while [ ! -e "$RA_TEST_LAUNCHER_GATE" ]; do sleep 0.02; done
exec "${realEnv}" "$@"
`,
    );
    chmodSync(path.join(bin, "env"), 0o755);
    const launch = runAsync("dev-start.sh", [], {
      RA_PORT: port,
      RA_FAKE_GH_REMOTE_STUB: "1",
      RA_FAKE_GH_HTTP_SERVER: "1",
      RA_FAKE_GH_TITLE: title,
      RA_TEST_PORT: port,
      RA_TEST_LAUNCHER_GATE: gate,
      RA_TEST_LAUNCHER_READY: ready,
      RA_TEST_LAUNCHER_PID_FILE: launcherPidFile,
    });
    let launcherPid = 0;
    try {
      await waitFor(() => existsSync(ready));
      launcherPid = Number(readFileSync(launcherPidFile, "utf8").trim());
      expect(launch.child.exitCode).toBeNull();
      expect(existsSync(path.join(state, "forward-cs-one.meta"))).toBe(false);
      writeFileSync(gate, "");
      const result = await launch.done;
      expect(result.status, `${result.stdout}\n${result.stderr}`).toBe(0);
      expect(readFileSync(path.join(state, "forward-cs-one.meta"), "utf8")).toContain(`pid=${launcherPid}\n`);

      expect(run("dev-stop.sh", [], {
        RA_PORT: port,
        RA_FAKE_GH_REMOTE_STUB: "1",
      }).status).toBe(0);
    } finally {
      writeFileSync(gate, "");
      if (launcherPid > 0 && live(launcherPid)) {
        try { process.kill(launcherPid, "SIGKILL"); } catch { /* already gone */ }
      }
      if (launch.child.exitCode === null) launch.child.kill("SIGKILL");
    }
  }, 20000);

  it("does not match a forward that belongs to a different Codespace", () => {
    fakeGh("cs-one\\tAvailable\\ncs-two\\tAvailable\\n");
    const fwd = fakeForward("codespace ports forward 3000:3000 -c cs-two");
    try {
      writeForwardMeta(fwd.pid!);
      const r = run("dev-stop.sh", ["--dry-run", "--name", "cs-one"]);
      expect(r.stdout).not.toContain("Closing port forward");
    } finally {
      fwd.kill();
    }
  });

  linuxIt("shares a host lifecycle lock between overlapping start and stop", async () => {
    fakeGh("cs-one\\tShutdown\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(path.join(work, "node_modules"), { recursive: true });
    writeFileSync(path.join(bin, "npm"), "#!/usr/bin/env bash\nexit 1\n");
    chmodSync(path.join(bin, "npm"), 0o755);
    const start = runAsync("dev-start.sh", [], {
      RA_FAKE_GH_DELAY: "0.5",
      RA_REMOTE_DIR: work,
      RA_PORT: String(45500 + (process.pid % 300)),
      RA_PID_FILE: path.join(tmp, "remote.pid"),
      RA_REMOTE_SHELL_FLAGS: "-c",
    });
    try {
      await waitFor(() => existsSync(path.join(tmp, "state/lifecycle.lock/owner")));
      const owner = readFileSync(path.join(tmp, "state/lifecycle.lock/owner"), "utf8");
      const stop = run("dev-stop.sh", []);
      expect(stop.status).not.toBe(0);
      expect(stop.stderr).toContain("another start/stop is in progress");
      expect(readFileSync(path.join(tmp, "state/lifecycle.lock/owner"), "utf8")).toBe(owner);
      const result = await start.done;
      expect(result.status).not.toBe(0);
      expect(existsSync(path.join(tmp, "state/lifecycle.lock"))).toBe(false);
    } finally {
      start.child.kill("SIGKILL");
    }
  }, 20000);

  linuxIt("retains a verified forward record when TERM is ignored and removes it only after forced exit", async () => {
    fakeGh("cs-one\\tAvailable\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(work);
    const remotePidFile = path.join(tmp, "remote.pid");
    const title = "gh codespace ports forward 3000:3000 -c cs-one";
    const fwd = fakeForward("codespace ports forward 3000:3000 -c cs-one", {
      RA_FAKE_GH_TERM_RESIST: "1",
      RA_FAKE_GH_TITLE: title,
    });
    const metadata = path.join(tmp, "state/forward-cs-one.meta");
    const env = { RA_REMOTE_DIR: work, RA_PID_FILE: remotePidFile, RA_LOG_FILE: path.join(tmp, "remote.log") };
    try {
      writeForwardMeta(fwd.pid!);
      await waitFor(() => spawnSync("ps", ["-p", String(fwd.pid), "-o", "command="], { encoding: "utf8" }).stdout.trim() === title);
      const first = run("dev-stop.sh", [], env);
      expect(first.status).not.toBe(0);
      expect(first.stdout).toContain("ownership record retained");
      expect(existsSync(metadata)).toBe(true);
      expect(alive(fwd.pid!)).toBe(true);
      const second = run("dev-stop.sh", ["--force"], env);
      expect(second.status, `${second.stdout}\n${second.stderr}`).toBe(0);
      expect(existsSync(metadata)).toBe(false);
      if (fwd.exitCode === null && fwd.signalCode === null) {
        await new Promise<void>((resolve) => fwd.once("exit", () => resolve()));
      }
      expect(alive(fwd.pid!)).toBe(false);
    } finally {
      try { process.kill(fwd.pid!, "SIGKILL"); } catch { /* already gone */ }
    }
  }, 20000);

  it("stop only stops the intended Codespace", () => {
    fakeGh("a\\tAvailable\\nb\\tAvailable\\n");
    const r = run("dev-stop.sh", ["--dry-run", "--name", "b"]);
    expect(r.stdout).toContain("[dry-run] gh codespace stop -c b");
    expect(r.stdout).not.toContain("stop -c a");
  });

  linuxIt("uses the documented gh codespace ssh command and pipes bash -s arguments", () => {
    fakeGh("cs-one\\tAvailable\\n");
    const work = path.join(tmp, "remote");
    mkdirSync(path.join(work, "node_modules"), { recursive: true });
    const port = String(44000 + (process.pid % 1000));
    const pidFile = path.join(tmp, "remote.pid");
    const remoteScript = readFileSync(path.join(scripts, "remote-dev.sh"));
    const invoke = (action: string) => spawnSync(
      path.join(bin, "gh"),
      ["codespace", "ssh", "-c", "cs-one", "--", "bash", "-s", "--", action, work, port, "0", "pipe-test"],
      {
        encoding: "utf8",
        input: remoteScript,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          RA_PID_FILE: pidFile,
          RA_LOG_FILE: path.join(tmp, "remote.log"),
          RA_REMOTE_SHELL_FLAGS: "-c",
        },
      },
    );
    writeFileSync(path.join(bin, "npm"), `#!/usr/bin/env bash\nnode -e "require('http').createServer((q,r)=>r.end('ok')).listen(Number(process.env.PORT))" & wait\n`);
    chmodSync(path.join(bin, "npm"), 0o755);
    try {
      const start = invoke("start");
      expect(start.status).toBe(0);
      expect(start.stdout).toContain("RA_STATUS=started");
      expect(readFileSync(pidFile, "utf8")).toContain(`port=${port}\n`);
      expect(invoke("stop").status).toBe(0);
    } finally {
      if (existsSync(pidFile)) {
        const pid = Number(readFileSync(pidFile, "utf8").match(/^pid=(\d+)$/m)?.[1]);
        if (pid > 0) { try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ } }
      }
    }
  }, 30000);
});

linuxDescribe("remote-dev.sh", () => {
  const PORT = String(38000 + (process.pid % 1000));
  let pidFile: string;
  let work: string;
  const sh = (cmd: string, cwd = work) => spawnSync("bash", ["-c", cmd], { cwd, encoding: "utf8" });
  const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
  const running = (pid: number) => {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      return !/^\d+ \(.*\) [ZX]/.test(stat);
    } catch { return false; }
  };
  const liveGroup = (group: number) => {
    try {
      return readdirSync("/proc").some((entry) => {
        if (!/^\d+$/.test(entry)) return false;
        try {
          const stat = readFileSync(`/proc/${entry}/stat`, "utf8");
          const fields = stat.slice(stat.lastIndexOf(") ") + 2).split(" ");
          return fields[0] !== "Z" && fields[0] !== "X" && Number(fields[2]) === group && Number(fields[3]) === group;
        } catch { return false; }
      });
    } catch { return false; }
  };

  function remote(action: string, extra: Record<string, string> = {}, force = "0", runId = "test-run", dir = work, mode = "dev") {
    return spawnSync("bash", [path.join(scripts, "remote-dev.sh"), action, dir, PORT, force, runId, mode], {
      encoding: "utf8",
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        RA_PID_FILE: pidFile,
        RA_LOG_FILE: path.join(tmp, "dev.log"),
        RA_REMOTE_SHELL_FLAGS: "-c",
        ...extra,
      },
    });
  }
  function remoteAsync(action: string, extra: Record<string, string> = {}, force = "0", runId = "async-run") {
    const child = spawn("bash", [path.join(scripts, "remote-dev.sh"), action, work, PORT, force, runId], {
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        RA_PID_FILE: pidFile,
        RA_LOG_FILE: path.join(tmp, "dev.log"),
        RA_REMOTE_SHELL_FLAGS: "-c",
        ...extra,
      },
    });
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    const done = new Promise<{ status: number | null; stdout: string; stderr: string }>((resolve) => {
      child.on("close", (status) => resolve({ status, stdout, stderr }));
    });
    return { child, done };
  }
  const meta = (k: string) => readFileSync(pidFile, "utf8").match(new RegExp(`^${k}=(.*)$`, "m"))?.[1] ?? "";
  const listening = () => spawnSync("bash", ["-c", `(exec 3<>/dev/tcp/127.0.0.1/${PORT}) 2>/dev/null`]).status === 0;

  function fakeNpm(body: string) {
    const f = path.join(bin, "npm");
    writeFileSync(f, `#!/usr/bin/env bash\n${body}\n`);
    chmodSync(f, 0o755);
  }
  const serverNpm = `node -e "require('http').createServer((q,r)=>r.end('ok')).listen(Number(process.env.PORT))" & wait`;

  beforeEach(() => {
    work = path.join(tmp, "work");
    mkdirSync(work);
    pidFile = path.join(tmp, "dev.pid");
    sh("git init -q && git config user.email t@example.com && git config user.name t");
    writeFileSync(path.join(work, "next-env.d.ts"), 'import "./.next/types/routes.d.ts";\n');
    sh("mkdir node_modules && git add . && git commit -qm x");
  });
  afterEach(() => {
    if (existsSync(pidFile)) {
      const pid = Number(meta("pid"));
      if (pid > 0) { try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ } }
    }
  });

  it("starts once, reuses on a second start, and stops its own process group", () => {
    fakeNpm(serverNpm);
    const first = remote("start");
    expect(first.stderr).toBe("");
    expect(first.stdout).toContain("RA_STATUS=started");
    const pid = Number(meta("pid"));
    expect(listening()).toBe(true);

    const second = remote("start");
    expect(second.stdout).toContain("RA_STATUS=reused");
    expect(Number(meta("pid"))).toBe(pid);
    expect(meta("port")).toBe(PORT);

    const unrelatedCleanup = remote("stop-start", {}, "0", "different-run");
    expect(unrelatedCleanup.stdout).toContain("leaving the recorded server untouched");
    expect(alive(pid)).toBe(true);

    const stop = remote("stop");
    expect(stop.status).toBe(0);
    expect(alive(pid)).toBe(false);
    expect(listening()).toBe(false);
    expect(existsSync(pidFile)).toBe(false);
  }, 30000);

  function setupPersonalFixture() {
    writeFileSync(path.join(work, ".gitignore"), ".data/\n.env.local\n.next/\nnode_modules/\n");
    writeFileSync(path.join(work, "package-lock.json"), "{}\n");
    mkdirSync(path.join(work, "scripts"));
    writeFileSync(path.join(work, "scripts/dataset-profile.mjs"), readFileSync(path.join(scripts, "dataset-profile.mjs")));
    mkdirSync(path.join(work, ".data"));
    writeFileSync(path.join(work, ".env.local"), [
      "RA_STORAGE_BACKEND=supabase", "RA_DATASET_MODE=fictional",
      "RA_DB_OWNER_ID=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", "",
    ].join("\n"));
    writeFileSync(path.join(work, ".data/personal.env"), [
      "RA_DATASET_MODE=personal", "RA_STORAGE_BACKEND=supabase",
      "RA_PERSONAL_DATA_ENABLED=yes", "RA_PERSONAL_SUPABASE_URL=https://fictional.supabase.co",
      "RA_PERSONAL_SUPABASE_SECRET_KEY=sb_secret_fixture_only",
      "RA_PERSONAL_DB_OWNER_ID=bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", "",
    ].join("\n"), { mode: 0o600 });
    expect(sh("git add . && git commit -qm personal-fixture && git branch -M main && git remote add origin .").status).toBe(0);
    fakeNpm(`
case "$1:$2" in
  ci:*) mkdir -p node_modules; echo ci >> "${tmp}/personal-npm.log" ;;
  run:build)
    [ "$RA_STORAGE_BACKEND" = json ] && [ "$RA_DATASET_MODE" = fictional ] || exit 10
    mkdir -p .next; echo fixture-build >.next/BUILD_ID
    echo build >> "${tmp}/personal-npm.log" ;;
  run:personal)
    echo start >> "${tmp}/personal-npm.log"
    exec node --env-file=.env.local --env-file=.data/personal.env -e '
      if(process.env.RA_PERSONAL_DB_OWNER_ID !== "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb") process.exit(11);
      require("http").createServer((q,r)=>r.end("ok")).listen(Number(process.env.PORT), "127.0.0.1");
    ' ;;
  *) exit 12 ;;
esac`);
  }

  it("personal launch scrubs test overrides, reuses its server/build, and refuses cross-mode stop", () => {
    setupPersonalFixture();
    const env = { CODESPACES: "true", RA_PERSONAL_DB_OWNER_ID: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
      RA_PERSONAL_SUPABASE_SECRET_KEY: "sb_secret_wrong_fixture" };
    const personal = (action: string, runId = "personal-fixture") => remote(action, env, "0", runId, work, "personal");
    const first = personal("start");
    expect(first.status, first.stdout + first.stderr).toBe(0);
    expect(first.stdout).toContain("RA_STATUS=started");
    // The host buffers stdout for ownership diagnostics; stderr stays live.
    const stages = [
      "Checking reviewed code and saved private configuration",
      "Reviewed main tree and saved personal profile verified",
      "Installing reviewed locked dependencies",
      "Building reviewed production code",
      "Starting the private personal application",
    ];
    let previous = -1;
    for (const stage of stages) {
      const position = first.stderr.indexOf(stage);
      expect(position, stage).toBeGreaterThan(previous);
      expect(first.stdout).not.toContain(stage);
      previous = position;
    }
    expect(first.stdout + first.stderr).not.toContain("sb_secret_fixture_only");
    expect(first.stdout + first.stderr).not.toContain("bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb");
    const pid = Number(meta("pid"));
    expect(listening()).toBe(true);
    expect(remote("stop").status).not.toBe(0);
    expect(alive(pid)).toBe(true);
    expect(remote("start").status).not.toBe(0);
    const repeat = personal("start", "personal-repeat");
    expect(repeat.status, repeat.stdout + repeat.stderr).toBe(0);
    expect(repeat.stdout).toContain("RA_STATUS=reused");
    expect(Number(meta("pid"))).toBe(pid);
    expect(personal("stop").status).toBe(0);
    expect(listening()).toBe(false);
    const restarted = personal("start", "personal-restart");
    expect(restarted.status, restarted.stdout + restarted.stderr).toBe(0);
    expect(restarted.stderr).toContain("Reusing reviewed production build");
    expect(restarted.stderr).not.toContain("Installing reviewed locked dependencies");
    expect(restarted.stderr).not.toContain("Building reviewed production code");
    expect(restarted.stdout).not.toContain("Reusing reviewed production build");
    expect(readFileSync(path.join(tmp, "personal-npm.log"), "utf8")).toBe("ci\nbuild\nstart\nstart\n");
    expect(personal("stop").status).toBe(0);
    expect(listening()).toBe(false);
    expect(existsSync(pidFile)).toBe(false);
  }, 60000);

  it("personal launch rejects a dirty checkout or a different main tree before starting", () => {
    setupPersonalFixture();
    const launch = () => remote("start", { CODESPACES: "true" }, "0", "personal-fixture", work, "personal");
    writeFileSync(path.join(work, "local-user-work.txt"), "preserve this");
    expect(launch().stderr).toContain("uncommitted application changes");
    expect(readFileSync(path.join(work, "local-user-work.txt"), "utf8")).toBe("preserve this");
    expect(sh("git switch -qc unreviewed && git add local-user-work.txt && git commit -qm unreviewed").status).toBe(0);
    expect(launch().stderr).toContain("differs from current merged main");
    expect(existsSync(pidFile)).toBe(false);
    expect(existsSync(path.join(tmp, "personal-npm.log"))).toBe(false);
    expect(listening()).toBe(false);
  }, 30000);

  it("reopens a running earlier approved release and updates only after stop", () => {
    setupPersonalFixture();
    const personal = (action: string, runId = "personal-fixture") => remote(action, { CODESPACES: "true" }, "0", runId, work, "personal");
    const original = sh("git rev-parse HEAD").stdout.trim();
    const profile = readFileSync(path.join(work, ".data/personal.env"));
    const env = readFileSync(path.join(work, ".env.local"));
    writeFileSync(path.join(work, ".data", "backup.fixture"), "keep backup");
    const upstream = path.join(tmp, "upstream");
    expect(sh('git switch --detach && git worktree add -q "' + upstream + '" main').status).toBe(0);
    const first = personal("start");
    expect(first.status, first.stdout + first.stderr).toBe(0);
    const pid = Number(meta("pid"));
    writeFileSync(path.join(upstream, "reviewed.txt"), "approved update");
    expect(sh('git -C "' + upstream + '" add reviewed.txt && git -C "' + upstream + '" commit -qm update').status).toBe(0);
    const target = sh("git rev-parse main").stdout.trim();
    expect(target).not.toBe(original);
    const repeat = personal("start", "personal-repeat");
    expect(repeat.status, repeat.stdout + repeat.stderr).toBe(0);
    expect(repeat.stdout).toContain("RA_STATUS=reused");
    expect(repeat.stderr).toContain("A newer merged release is available");
    expect(Number(meta("pid"))).toBe(pid);
    expect(sh("git rev-parse HEAD").stdout.trim()).toBe(original);
    expect(existsSync(path.join(work, "reviewed.txt"))).toBe(false);
    expect(personal("stop").status).toBe(0);
    const next = personal("start", "personal-next");
    expect(next.status, next.stdout + next.stderr).toBe(0);
    expect(next.stderr).toContain("Installing the latest merged release");
    expect(sh("git rev-parse HEAD").stdout.trim()).toBe(target);
    expect(readFileSync(path.join(work, "reviewed.txt"), "utf8")).toBe("approved update");
    expect(readFileSync(path.join(work, ".env.local"))).toEqual(env);
    expect(readFileSync(path.join(work, ".data/personal.env"))).toEqual(profile);
    expect(statSync(path.join(work, ".data/personal.env")).mode & 0o777).toBe(0o600);
    expect(readFileSync(path.join(work, ".data", "backup.fixture"), "utf8")).toBe("keep backup");
    expect(readFileSync(path.join(tmp, "personal-npm.log"), "utf8")).toBe("ci\nbuild\nstart\nbuild\nstart\n");
    expect(personal("stop").status).toBe(0);
  }, 60000);

  it("refuses an update into protected data, or a named branch", () => {
    setupPersonalFixture();
    const launch = () => remote("start", { CODESPACES: "true" }, "0", "personal-fixture", work, "personal");
    const original = sh("git rev-parse HEAD").stdout.trim();
    const profile = readFileSync(path.join(work, ".data/personal.env"));
    const upstream = path.join(tmp, "upstream");
    expect(sh('git switch -qc local-work && git worktree add -q "' + upstream + '" main').status).toBe(0);
    mkdirSync(path.join(upstream, ".data"), { recursive: true });
    writeFileSync(path.join(upstream, ".data/personal.env"), "invented tracked conflict");
    expect(sh('git -C "' + upstream + '" add -f .data/personal.env && git -C "' + upstream + '" commit -qm unsafe').status).toBe(0);
    expect(launch().stderr).toContain("not an earlier detached main release");
    expect(sh("git rev-parse HEAD").stdout.trim()).toBe(original);
    expect(sh("git switch --detach").status).toBe(0);
    expect(launch().stderr).toContain("protected local data or configuration");
    expect(sh("git rev-parse HEAD").stdout.trim()).toBe(original);
    expect(readFileSync(path.join(work, ".data/personal.env"))).toEqual(profile);
    expect(existsSync(pidFile)).toBe(false);
    expect(existsSync(path.join(tmp, "personal-npm.log"))).toBe(false);
    expect(listening()).toBe(false);
  }, 30000);

  it("uses the actual npm CLI and a local Node server for start, reuse, and stop", () => {
    if (spawnSync("npm", ["--version"]).status !== 0) return;
    writeFileSync(path.join(work, "package.json"), JSON.stringify({ scripts: { dev: "node server.js" } }));
    writeFileSync(
      path.join(work, "server.js"),
      'require("http").createServer((req, res) => res.end("ok")).listen(Number(process.env.PORT));\n',
    );

    const first = remote("start", {}, "0", "real-npm-run");
    expect(first.status, `${first.stdout}\n${first.stderr}`).toBe(0);
    expect(first.stdout).toContain("RA_STATUS=started");
    expect(listening()).toBe(true);

    const second = remote("start", {}, "0", "real-npm-run");
    expect(second.status).toBe(0);
    expect(second.stdout).toContain("RA_STATUS=reused");

    const stopped = remote("stop", {}, "0", "real-npm-run");
    expect(stopped.status).toBe(0);
    expect(listening()).toBe(false);
    expect(existsSync(pidFile)).toBe(false);
  }, 30000);

  it("reuses and stops the handoff leader after a legitimate title transition", () => {
    fakeNpm(`exec node -e 'process.title="next dev"; require("http").createServer((q,r)=>r.end("ok")).listen(Number(process.env.PORT)); setInterval(()=>{},1000)'`);
    const first = remote("start", {}, "0", "title-transition");
    expect(first.status, `${first.stdout}\n${first.stderr}`).toBe(0);
    expect(first.stdout).toContain("RA_STATUS=started");
    const pid = Number(meta("pid"));
    expect(readFileSync(`/proc/${pid}/cmdline`).toString().startsWith("next dev")).toBe(true);
    expect(remote("start").stdout).toContain("RA_STATUS=reused");
    expect(remote("stop").status).toBe(0);
    expect(alive(pid)).toBe(false);
    expect(listening()).toBe(false);
  }, 30000);

  it("reports the exact failed member predicate without changing cleanup behavior", () => {
    fakeNpm(serverNpm);
    const realReadlink = spawnSync("which", ["readlink"], { encoding: "utf8" }).stdout.trim();
    const readlinkCount = path.join(tmp, "readlink-count");
    writeFileSync(
      path.join(bin, "readlink"),
      `#!/usr/bin/env bash
if [ "\${1:-}" = "-f" ] && [[ "\${2:-}" = /proc/*/cwd ]]; then
  count=0
  [ ! -f "\${RA_TEST_READLINK_COUNT}" ] || count="$(cat "\${RA_TEST_READLINK_COUNT}")"
  count=$((count + 1))
  printf '%s\\n' "$count" > "\${RA_TEST_READLINK_COUNT}"
  if [ "$count" -eq 1 ]; then printf '%s\\n' /diagnostic-test-mismatch; exit 0; fi
fi
exec "${realReadlink}" "$@"
`,
    );
    chmodSync(path.join(bin, "readlink"), 0o755);

    const result = remote("start", { RA_TEST_READLINK_COUNT: readlinkCount }, "0", "diag-test");
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("published dev server ownership record could not be verified");
    expect(result.stdout).toMatch(
      /RA_DIAG v=1 code=member_cwd_mismatch pid=\d+ member_pid=\d+ state=[A-Z] record=match session=match group=match start=match cwd=mismatch owner=unknown port=unknown command=unknown enumeration=match/,
    );
    expect(result.stdout).not.toContain("RA_DEV_OWNER=");
    expect(result.stdout).not.toContain("npm run dev");
    expect(existsSync(pidFile)).toBe(false);
    expect(existsSync(`${pidFile}.lock`)).toBe(false);
    expect(listening()).toBe(false);
  }, 30000);

  it("cleans up an interrupted launch before its ownership record is published", async () => {
    fakeNpm("sleep 60");
    const launch = remoteAsync("start", {}, "0", "interrupt-run");
    const handoff = `${pidFile}.launch.interrupt-run.${launch.child.pid}`;
    try {
      await waitFor(() => existsSync(handoff));
      const group = Number(readFileSync(handoff, "utf8").trim().split(":")[0]);
      launch.child.kill("SIGTERM");
      const result = await launch.done;
      expect(result.status).toBe(143);
      expect(result.stderr).not.toContain("could not be verified as terminated");
      expect(existsSync(pidFile)).toBe(false);
      expect(existsSync(handoff)).toBe(false);
      expect(existsSync(`${pidFile}.lock`)).toBe(false);
      expect(liveGroup(group)).toBe(false);
    } finally {
      launch.child.kill("SIGKILL");
    }
  }, 30000);

  it("terminates a live pre-session launcher before releasing the remote lock", async () => {
    fakeNpm("sleep 30");
    const realSetsid = spawnSync("which", ["setsid"], { encoding: "utf8" }).stdout.trim();
    const gate = path.join(tmp, "setsid-gate");
    const launcherPidFile = path.join(tmp, "setsid-launcher.pid");
    writeFileSync(
      path.join(bin, "setsid"),
      `#!/usr/bin/env bash
printf '%s\\n' "$$" > "$RA_TEST_SETSID_PID_FILE"
while [ ! -e "$RA_TEST_SETSID_GATE" ]; do sleep 0.02; done
exec "${realSetsid}" "$@"
`,
    );
    chmodSync(path.join(bin, "setsid"), 0o755);
    const launch = remoteAsync("start", { RA_TEST_SETSID_GATE: gate, RA_TEST_SETSID_PID_FILE: launcherPidFile });
    let launcherPid = 0;
    try {
      await waitFor(() => existsSync(launcherPidFile));
      launcherPid = Number(readFileSync(launcherPidFile, "utf8").trim());
      expect(launcherPid).toBeGreaterThan(0);

      launch.child.kill("SIGTERM");
      const result = await launch.done;
      expect(result.status).toBe(143);
      expect(running(launcherPid)).toBe(false);
      expect(existsSync(pidFile)).toBe(false);
      expect(existsSync(`${pidFile}.lock`)).toBe(false);
      expect(readdirSync(tmp).some((entry) => entry.includes(".launch."))).toBe(false);
    } finally {
      if (launcherPid > 0 && alive(launcherPid)) {
        try { process.kill(launcherPid, "SIGKILL"); } catch { /* already gone */ }
      }
      if (launch.child.exitCode === null) launch.child.kill("SIGKILL");
    }
  }, 30000);

  it("cleans up after an ownership-record write failure without publishing a server", async () => {
    fakeNpm(serverNpm);
    writeFileSync(
      path.join(bin, "mktemp"),
      '#!/usr/bin/env bash\ntarget="${1/XXXXXX/writefail}"\nln -s /dev/full "$target" || exit 1\nprintf "%s\\n" "$target"\n',
    );
    chmodSync(path.join(bin, "mktemp"), 0o755);
    const launch = remoteAsync("start", {}, "0", "write-failure");
    const handoff = `${pidFile}.launch.write-failure.${launch.child.pid}`;
    const tempRecord = `${pidFile}.tmp.writefail`;
    try {
      await waitFor(() => existsSync(handoff));
      const result = await launch.done;
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("could not write complete dev server ownership record");
      expect(existsSync(pidFile)).toBe(false);
      expect(existsSync(handoff)).toBe(false);
      expect(existsSync(tempRecord)).toBe(false);
      expect(existsSync(`${pidFile}.lock`)).toBe(false);
      expect(listening()).toBe(false);
    } finally {
      launch.child.kill("SIGKILL");
    }
  }, 30000);

  it("preserves an existing record and cleans up the launch when publication collides", () => {
    const collision = path.join(tmp, "existing.pid");
    const original = "pid=another-run\nstart=unchanged\nowner=another-owner\n";
    writeFileSync(collision, original);
    fakeNpm(`cp "\${RA_COLLISION_RECORD_SOURCE}" "\${RA_PID_FILE}"\n${serverNpm}`);
    const result = remote("start", { RA_COLLISION_RECORD_SOURCE: collision }, "0", "collision-run");
    expect(result.status).not.toBe(0);
    expect(result.stderr).toContain("a process record appeared during launch");
    expect(readFileSync(pidFile, "utf8")).toBe(original);
    expect(existsSync(`${pidFile}.lock`)).toBe(false);
    expect(listening()).toBe(false);
  }, 30000);

  it.each(["start", "stop"] as const)("serializes remote start against concurrent %s", async (contender) => {
    fakeNpm(`sleep 1\n${serverNpm}`);
    const first = remoteAsync("start");
    try {
      await waitFor(() => existsSync(`${pidFile}.lock/owner`));
      const competing = remote(contender, {}, "0", "other-run");
      expect(competing.status).not.toBe(0);
      expect(competing.stderr).toContain("another dev start/stop is in progress");
      const result = await first.done;
      expect(result.status).toBe(0);
      expect(existsSync(`${pidFile}.lock`)).toBe(false);
      expect(remote("stop").status).toBe(0);
    } finally {
      first.child.kill("SIGKILL");
    }
  }, 30000);

  it("normalizes trailing slash, parent and symlink workspace paths for reuse and stop", () => {
    fakeNpm(serverNpm);
    const symlink = path.join(tmp, "work-link");
    symlinkSync(work, symlink);
    try {
      const started = remote("start", {}, "0", "path-run", `${work}/`);
      expect(started.status).toBe(0);
      expect(meta("dir")).toBe(work);
      const reused = remote("start", {}, "0", "other-run", path.join(work, "..", path.basename(work)));
      expect(reused.stdout).toContain("RA_STATUS=reused");
      const stopped = remote("stop", {}, "0", "path-run", symlink);
      expect(stopped.status).toBe(0);
      expect(existsSync(pidFile)).toBe(false);
    } finally {
      if (existsSync(pidFile)) {
        const pid = Number(meta("pid"));
        if (pid > 0) { try { process.kill(-pid, "SIGKILL"); } catch { /* already gone */ } }
      }
    }
  }, 30000);

  it("recognizes an npm process title padded with trailing NUL bytes", () => {
    fakeNpm(`exec node -e 'process.title="npm run dev"; require("http").createServer((q,r)=>r.end("ok")).listen(Number(process.env.PORT)); setInterval(()=>{},1000)'`);
    const start = remote("start");
    expect(start.status).toBe(0);
    const pid = Number(meta("pid"));
    expect(readFileSync(`/proc/${pid}/cmdline`).includes(0)).toBe(true);
    expect(remote("start").stdout).toContain("RA_STATUS=reused");
    expect(remote("stop").status).toBe(0);
  }, 30000);

  it("waits for the whole launch group and force-kills a resistant child after its leader exits", () => {
    const childFile = path.join(tmp, "child.pid");
    fakeNpm(`node -e 'process.on("SIGTERM",()=>{}); require("http").createServer((q,r)=>r.end("ok")).listen(Number(process.env.PORT)); setInterval(()=>{},1000)' &
child=$!
echo "$child" > "$RA_CHILD_FILE"
trap 'exit 0' TERM
wait "$child"`);
    const start = remote("start", { RA_CHILD_FILE: childFile });
    expect(start.status).toBe(0);
    const leader = Number(meta("pid"));
    const child = Number(readFileSync(childFile, "utf8"));
    const stop = remote("stop", {}, "1");
    expect(stop.status).toBe(0);
    expect(stop.stdout).toContain("Dev server stopped");
    expect(listening()).toBe(false);
    expect(existsSync(pidFile)).toBe(false);
    expect(alive(child)).toBe(false);
    expect(leader).toBeGreaterThan(0);
  }, 30000);

  it("leaves nothing behind and no record when the server exits during startup", () => {
    fakeNpm("exit 1");
    const r = remote("start");
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("exited");
    expect(existsSync(pidFile)).toBe(false);
    expect(listening()).toBe(false);
  });

  it("refuses to start when the port is held by an unrelated process", () => {
    const squatter = spawn("node", ["-e", `require('http').createServer().listen(${PORT})`]);
    try {
      spawnSync("sleep", ["1"]);
      fakeNpm(serverNpm);
      const r = remote("start");
      expect(r.status).not.toBe(0);
      expect(r.stderr).toContain("already in use");
      expect(alive(squatter.pid!)).toBe(true);
    } finally {
      squatter.kill();
    }
  });

  it("never signals a stale or mismatched record (PID reuse, wrong dir/port, wrong command)", () => {
    const sleeper = spawn("setsid", ["sleep", "30"]);
    try {
      spawnSync("sleep", ["0.3"]);
      const pid = sleeper.pid!;
      const stat = readFileSync(`/proc/${pid}/stat`, "utf8");
      const start = stat.slice(stat.lastIndexOf(") ") + 2).split(" ")[19];
      const write = (o: Record<string, string>) => {
        const m = { pid: String(pid), start, dir: work, port: PORT, ...o };
        writeFileSync(pidFile, Object.entries(m).map(([k, v]) => `${k}=${v}`).join("\n") + "\n");
      };
      for (const o of <Record<string, string>[]>[{}, { start: "1" }, { dir: "/nowhere" }, { port: "1" }]) {
        write(o);
        const r = remote("stop", {}, "1");
        expect(`${r.stdout}\n${r.stderr}`).toContain("not signalling");
        expect(alive(pid)).toBe(true);
      }
    } finally {
      try { process.kill(-sleeper.pid!, "SIGKILL"); } catch { /* ignore */ }
    }
  });

  describe("next-env.d.ts", () => {
    const f = () => path.join(work, "next-env.d.ts");
    const generated = 'import "./.next/dev/types/routes.d.ts";\n';
    const original = 'import "./.next/types/routes.d.ts";\n';
    const writeMeta = () => writeFileSync(pidFile, `pid=99999999\nstart=0\ndir=${work}\nport=${PORT}\nowner=test-owner\nrun_id=test-run\n`);

    it("leaves generated-only changes for manual review", () => {
      writeMeta();
      writeFileSync(f(), generated);
      const r = remote("stop");
      expect(r.stdout).toContain("left untouched");
      expect(readFileSync(f(), "utf8")).toBe(generated);
    });

    it("preserves unstaged user edits mixed with generated changes", () => {
      writeMeta();
      writeFileSync(f(), generated + "const mine = 1;\n");
      const contents = readFileSync(f(), "utf8");
      expect(remote("stop").stdout).toContain("left untouched");
      expect(readFileSync(f(), "utf8")).toBe(contents);
    });

    it("preserves staged and unstaged edits exactly", () => {
      writeMeta();
      writeFileSync(f(), original + "const staged = 1;\n");
      sh("git add next-env.d.ts");
      writeFileSync(f(), original + "const staged = 1;\n" + generated);
      const contents = readFileSync(f(), "utf8");
      const index = sh("git show :next-env.d.ts").stdout;
      const r = remote("stop");
      expect(r.stdout).toContain("left untouched");
      expect(readFileSync(f(), "utf8")).toBe(contents);
      expect(sh("git show :next-env.d.ts").stdout).toBe(index);
      expect(sh("git diff --cached --name-only").stdout).toContain("next-env.d.ts");
    });

    it.each([
      ["a custom triple-slash type reference", '/// <reference types="node" />\n'],
      ["a user edit resembling generated output", 'import "./.next/types/user-routes.d.ts";\n'],
    ])("preserves %s with forced color and external diff configured", (_label, edit) => {
      writeMeta();
      writeFileSync(f(), edit);
      const contents = readFileSync(f(), "utf8");
      const external = path.join(tmp, "external-diff-called");
      sh(`git config color.diff always && git config diff.external '${path.join(tmp, "external-diff")}'`);
      writeFileSync(path.join(tmp, "external-diff"), `#!/usr/bin/env bash\ntouch '${external}'\n`);
      chmodSync(path.join(tmp, "external-diff"), 0o755);
      const r = remote("stop");
      expect(r.stdout).toContain("left untouched");
      expect(readFileSync(f(), "utf8")).toBe(contents);
      expect(existsSync(external)).toBe(false);
    });
  });
});

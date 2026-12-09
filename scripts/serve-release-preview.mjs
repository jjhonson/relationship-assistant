// Supervise only the loopback app in the launcher's temporary fictional archive.
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";

const route = process.argv[2];
if (!["/", "/relationships"].includes(route) || process.env.RA_RELEASE_PREVIEW !== "fictional" ||
    process.env.RA_DATASET_MODE !== "fictional" || process.env.RA_STORAGE_BACKEND !== "json") {
  throw Error("Expected the isolated fictional launcher.");
}
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next","dev","--hostname","127.0.0.1","--port","3002"],
  {stdio:"inherit",detached:true});
const lifetime = new AbortController();
function signalGroup(signal) {
  if (!child.pid) return;
  try { process.kill(-child.pid,signal); } catch (error) { if (error.code !== "ESRCH") throw error; }
}
function stop() {
  lifetime.abort();
  signalGroup("SIGTERM");
  setTimeout(()=>signalGroup("SIGKILL"),4000).unref();
}
for (const signal of ["SIGINT","SIGTERM","SIGHUP"]) process.once(signal,stop);
const closed = new Promise(resolve=>{
  child.once("error",()=>resolve(1));
  child.once("exit",(code,signal)=>resolve(code ?? (signal ? 1 : 0)));
});
void closed.then(()=>lifetime.abort());
const deadline = AbortSignal.any([lifetime.signal,AbortSignal.timeout(120_000)]);
let ready = false;
let status = "The server has not answered.";
console.log("Waiting up to two minutes for the fictional page to compile and respond.");
while (!deadline.aborted) {
  try {
    const response = await fetch("http://127.0.0.1:3002"+route,{redirect:"error",signal:deadline});
    status = "The route returned HTTP "+response.status+".";
    if (response.ok && (await response.text()).includes("Fictional development")) {
      ready = true;
      console.log("Fictional preview ready "+route);
      break;
    }
    if (!response.ok) { await response.body?.cancel(); break; }
    status = "The route did not identify the fictional dataset.";
    break;
  } catch { if (!deadline.aborted) await delay(300); }
}
if (!lifetime.signal.aborted && !ready) {
  console.error("Fictional preview readiness failed. "+status+" See the compile output above.");
  process.exitCode = 1;
  stop();
}
const code = await closed;
signalGroup("SIGKILL");
process.exitCode ||= code;

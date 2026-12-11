"""Exercise a stamped source-archive production build on loopback with invented records."""
import argparse
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import tempfile
from time import monotonic, sleep
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("build", type=Path, help="Fresh git archive with npm ci and completed npm run build")
parser.add_argument("screenshots", type=Path)
args = parser.parse_args()
build = args.build.resolve()
output = args.screenshots.resolve()
output.mkdir(parents=True, exist_ok=True)
with tempfile.TemporaryDirectory(prefix="local-evaluation-exercise-") as work:
    app = Path(work)
    data = app / ".data"
    data.mkdir(mode=0o700)
    for name in [".next", "node_modules"]:
        (app / name).symlink_to(build / name, target_is_directory=True)
    shutil.copy2(build / "package.json", app)
    env = dict(PATH=os.environ["PATH"], HOME=work, NODE_ENV="production", CODESPACES="true",
               NEXT_TELEMETRY_DISABLED="1", RA_DATASET_MODE="personal", RA_STORAGE_BACKEND="supabase",
               RA_PERSONAL_DATA_ENABLED="yes", RA_PERSONAL_LOCAL_EVALUATION="selected-v1",
               RA_PERSONAL_SUPABASE_URL="https://example.supabase.co", RA_PERSONAL_SUPABASE_SECRET_KEY="sb_secret_browser_fixture",
               RA_DB_OWNER_ID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", RA_PERSONAL_DB_OWNER_ID="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb")
    def node(code, cwd=app):
        return subprocess.check_output(["node", "--input-type=module", "-e", code], cwd=cwd, env=env, text=True).strip()
    env["RA_PERSONAL_EVALUATION_REVISION"] = node('import {evaluationBuild} from "./scripts/local-evaluation-revision.mjs"; console.log(evaluationBuild)', build)
    # Use the same fixture factory as the domain tests. No personal file is opened.
    fixture = node("""
      import {createServer} from "vite";
      const vite = await createServer({configFile:false,server:{middlewareMode:true,hmr:false,watch:null,ws:false}});
      try {
        const {experiencedPerson}=await vite.ssrLoadModule("/fixtures/connected-context.ts");
        const {createPersonalMoment}=await vite.ssrLoadModule("/src/lib/personal-moment.ts");
        const p=experiencedPerson("Fenn Vale","Built dry stone walls for a community garden",new Date());
        const m=createPersonalMoment({description:"I need help with dry stone walls"});
        console.log(JSON.stringify({version:1,raDatasetPurpose:"personal",moments:[m],relationships:[p],captures:[],connectionJourneys:[]}));
      } finally { await vite.close(); }
    """, build)
    document = json.loads(fixture)
    (data / "fixture.json").write_text(fixture)
    person = document["relationships"][0]
    source = person["sources"][-1]
    grant = (build / "scripts/local-evaluation-grant.mjs").as_uri()
    origin = "http://localhost:3001"
    with socket.socket() as check:
        check.bind(("127.0.0.1", 3001))
    server = subprocess.Popen(["node", "--import", str(Path(__file__).parent / "test/local-evaluation-browser.mjs"),
                               str(build / "node_modules/next/dist/bin/next"), "start", "--hostname", "127.0.0.1", "--port", "3001"],
                              cwd=app, env=env)
    try:
        deadline = monotonic() + 20
        while server.poll() is None and monotonic() < deadline:
            with socket.socket() as check:
                if check.connect_ex(("127.0.0.1", 3001)) == 0:
                    break
            sleep(0.1)
        with sync_playwright() as pw:
            browser = pw.chromium.launch(executable_path=shutil.which("chromium"))
            for width in (1280, 390):
                ctx = browser.new_context(viewport={"width": width, "height": 880}, service_workers="block")
                ctx.route("**/*", lambda r: r.continue_() if urlsplit(r.request.url).netloc == "localhost:3001" else r.abort())
                page = ctx.new_page()
                page.goto(origin + "/relationships/" + person["id"] + "?evidence=" + source["id"] + "#saved-evidence")
                ref = page.get_by_role("link", name="Observation link", exact=False).get_attribute("href")
                page.goto(origin + "/moments")
                page.get_by_text("Evaluate one private connection", exact=True).click()
                code = node(f'import {{issueEvaluation}} from {json.dumps(grant)}; console.log(await issueEvaluation());')
                page.get_by_label("Approval code").fill(code)
                day = page.get_by_label("Plan date")
                day.fill(day.get_attribute("min"))
                page.get_by_label("Observation link", exact=True).fill(origin + ref)
                page.get_by_role("button", name="Review these sources").click()
                approve = page.get_by_role("button", name="Compare once privately")
                expect(approve).to_be_visible()
                approve.click()
                result = page.get_by_role("region", name="Private evaluation result")
                expect(result).to_contain_text("Saved paraphrase")
                expect(result).to_contain_text("Fenn Vale")
                assert page.evaluate("document.documentElement.scrollWidth <= innerWidth")
                result.scroll_into_view_if_needed()
                page.screenshot(path=output / f"local-evaluation-{width}.png", animations="disabled")
                page.get_by_role("button", name="Dismiss and end evaluation").click()
                expect(result).to_have_count(0)
                ctx.close()
                node(f'import {{revokeEvaluation}} from {json.dumps(grant)}; await revokeEvaluation();')
                print(f"Passed synthetic private evaluation at {width}px", flush=True)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=15)

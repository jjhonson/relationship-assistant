"""Build only archived Git source. All private-shaped inputs below are invented here."""
import json
import os
from pathlib import Path
import re
import shutil
import socket
import subprocess
import tempfile
import time
from urllib.error import URLError
from urllib.request import urlopen
from uuid import uuid4


if not __debug__:
    raise RuntimeError("Packaging verification requires Python assertions to be enabled.")


def private_path(path):
    first = path.parts[0]
    return (first in {".data", "credentials", "backups"} or
            first.startswith(".env") and first != ".env.example" or
            len(path.parts) == 1 and path.suffix in {".raenc", ".pem", ".key"})


def check_source_paths(paths):
    if any(private_path(Path(name)) for name in paths):
        raise ValueError("Private input path in build source. Use a clean reviewed source archive.")


def check_traces(app):
    dist = app / ".next"
    manifests = list(dist.rglob("*.nft.json"))
    manifests = [p for p in manifests if "standalone" not in p.relative_to(dist).parts]
    for route in ("page", "relationships/page"):
        assert dist / f"server/app/{route}.js.nft.json" in manifests, route
    required = dist / "required-server-files.json"
    required_files = json.loads(required.read_text())["files"]
    for name in (".next/routes-manifest.json", ".next/prerender-manifest.json"):
        assert name in required_files and (app / name).is_file(), name
    for manifest in manifests + [required]:
        base = app if manifest.name == "required-server-files.json" else manifest.parent
        for entry in json.loads(manifest.read_text())["files"]:
            relative = (base / entry).resolve().relative_to(app)
            assert not private_path(relative), f"Private path in {manifest.name}: {relative}"
    print(f"Verified {len(manifests)} trace manifests and required-server-files.", flush=True)


def check_output(root, marker, *, next_build=False):
    # Caches are build inputs for the next run. Inspect all distributable
    # bytes, including renamed or inlined values in generated JS or CSS.
    for current, dirs, files in os.walk(root):
        current = Path(current)
        if next_build and current == root and "cache" in dirs:
            dirs.remove("cache")
        for name in dirs + files:
            path = current / name
            relative = path.relative_to(root)
            assert not private_path(relative), f"Private path in output: {relative}"
            assert path.resolve().is_relative_to(root), f"External link in output: {relative}"
        for name in files:
            with (current / name).open("rb") as stream:
                tail = b""
                while chunk := stream.read(1024 * 1024):
                    block = tail + chunk
                    assert marker not in block, f"Canary content in output: {current.name}/{name}"
                    tail = block[-(len(marker) - 1):]


def smoke_bundle(bundle, env):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    proc = subprocess.Popen(["node", "server.js"], cwd=bundle,
                            env={**env, "PORT": str(port), "HOSTNAME": "127.0.0.1"})
    try:
        for attempt in range(100):
            try:
                with urlopen(origin, timeout=5) as response:
                    html = response.read().decode()
                break
            except URLError:
                if proc.poll() is not None or attempt == 99:
                    raise
                time.sleep(0.1)
        assert "Fictional development" in html
        with urlopen(origin + "/relationships", timeout=10) as response:
            assert "Fictional development" in response.read().decode()
        for extension in ["js", "css"]:
            asset = re.search(r'(?:href|src)="(/_next/static/[^"]+\.' + extension + r'(?:\?[^"]*)?)"', html)
            assert asset, extension
            with urlopen(origin + asset[1], timeout=10) as response:
                assert response.status == 200 and response.read(1), extension
    finally:
        proc.terminate()
        proc.wait(timeout=10)


def run():
    repo = Path(__file__).resolve().parents[1]
    rev = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=repo, text=True).strip()
    tracked = subprocess.check_output(["git", "ls-tree", "-rz", "--name-only", rev], cwd=repo)
    check_source_paths(os.fsdecode(tracked).rstrip("\0").split("\0"))
    with tempfile.TemporaryDirectory(prefix="ra-package-") as tmp:
        work = Path(tmp).resolve()
        app = work / "app"
        app.mkdir()
        (work / "home").mkdir()
        archive = work / "source.tar"
        subprocess.run(["git", "archive", "-o", archive, rev], cwd=repo, check=True)
        subprocess.run(["tar", "-xf", archive, "-C", app], check=True)
        env = {"PATH": os.environ["PATH"], "HOME": str(work / "home"), "CI": "true",
               "NEXT_TELEMETRY_DISABLED": "1", "RA_DATASET_MODE": "fictional",
               "RA_STORAGE_BACKEND": "json", "RA_SKIP_GEOGRAPHY_INSTALL": "yes"}
        transport = {k: os.environ[k] for k in ("HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "NODE_EXTRA_CA_CERTS", "SSL_CERT_FILE") if k in os.environ}
        subprocess.run(["npm", "ci", "--no-audit", "--no-fund", "--registry=https://registry.npmjs.org"],
                       cwd=app, env={**env, **transport}, check=True)

        marker = "fictional_packaging_" + uuid4().hex
        auto_copied = [".env", ".env.production"]
        canaries = [*auto_copied, ".env.local", ".env.production.local", ".data/relationships.json",
                    ".data/personal.env", ".data/local-evaluation.allow", ".data/local-evaluation.used",
                    "credentials/fictional.json", "backups/nested/sample.raenc",
                    "example.raenc", "sample.pem", "sample.key"]
        for name in canaries:
            path = app / name
            path.parent.mkdir(parents=True, exist_ok=True)
            with path.open("x") as f:
                f.write(f"RA_FICTIONAL_PACKAGE_CHECK={marker}\n")
        subprocess.run(["npm", "run", "build"], cwd=app, env=env, check=True)
        check_traces(app)
        check_output(app / ".next", marker.encode(), next_build=True)

        # Verify the framework build itself refuses the auto-copied dotenv
        # names, even if an operator bypasses the source-archive entry point.
        shutil.rmtree(app / ".next")
        standalone = {**env, "NEXT_PRIVATE_STANDALONE": "1"}
        for name in auto_copied:
            # Next also accepts a project path when launched outside the app.
            result = subprocess.run(["node", app / "node_modules/next/dist/bin/next", "build", app],
                                    cwd=work, env=standalone,
                                    stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
            assert result.returncode and b"Standalone packaging requires a clean source archive" in result.stdout
            assert not (app / ".next/standalone").exists()
            (app / name).unlink()  # Only remove our own test input.
        subprocess.run(["npm", "run", "build"], cwd=app, env=standalone, check=True)
        check_traces(app)
        bundle = work / "bundle"
        (app / ".next/standalone").rename(bundle)
        shutil.copytree(app / ".next/static", bundle / ".next/static", dirs_exist_ok=True)
        if (app / "public").is_dir():
            shutil.copytree(app / "public", bundle / "public", dirs_exist_ok=True)
        check_output(bundle, marker.encode())
        smoke_bundle(bundle, env)
        print(f"Verified physical standalone bundle, routes, JS and CSS at {rev}.")


if __name__ == "__main__":
    run()

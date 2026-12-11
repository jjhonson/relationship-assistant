"""Disposable repositories only; all diagnostic outcomes leave HEAD and files intact."""
from importlib.util import module_from_spec, spec_from_file_location
from pathlib import Path
import subprocess
import tempfile
import unittest

spec = spec_from_file_location("preflight", Path(__file__).resolve().parents[1] / "update-preflight.py")
preflight = module_from_spec(spec)
spec.loader.exec_module(preflight)


class Diagnostic(unittest.TestCase):
    def test_disposable_checkouts(self):
        for scenario in ("clean", "writer", "wrong approval", "wrong remote", "diverged", "dirty", "operation", "untracked", "ignored"):
            with self.subTest(scenario=scenario), tempfile.TemporaryDirectory() as root:
                repo = Path(root)
                def git(*args):
                    return subprocess.check_output(["git", "-C", repo, *args], stderr=subprocess.DEVNULL).decode().strip()
                git("init", "-b", "main")
                git("config", "user.email", "fixture@example.test")
                git("config", "user.name", "Fixture")
                git("remote", "add", "origin", preflight.ORIGIN)
                (repo / ".gitignore").write_text("ignored\n")
                git("add", ".gitignore")
                git("commit", "-m", "base")
                installed = git("rev-parse", "HEAD")
                git("switch", "-c", "review")
                for name in ("ignored", "incoming"):
                    (repo / name).write_text("candidate")
                    git("add", "-f", name)
                git("commit", "-m", "candidate")
                approved = git("rev-parse", "HEAD")
                git("update-ref", "refs/remotes/origin/main", approved)
                git("switch", "main")
                if scenario == "dirty":
                    (repo / ".gitignore").write_text("changed")
                if scenario == "operation":
                    (repo / ".git" / "sequencer").mkdir()
                if scenario in ("ignored", "untracked"):
                    (repo / ("ignored" if scenario == "ignored" else "incoming")).write_text("preserve")
                if scenario == "wrong remote":
                    git("remote", "set-url", "origin", "https://example.test/unexpected")
                if scenario == "diverged":
                    git("commit", "--allow-empty", "-m", "independent")
                    installed = git("rev-parse", "HEAD")
                try:
                    message = preflight.diagnose(repo, installed, approved, installed if scenario == "wrong approval" else approved,
                                                 writer_active=scenario == "writer")
                except subprocess.CalledProcessError:
                    self.assertEqual(scenario, "diverged")
                else:
                    self.assertTrue(message.startswith("Git checks passed" if scenario == "clean" else "Refused"), message)
                self.assertEqual(git("rev-parse", "HEAD"), installed)
                if scenario in ("ignored", "untracked"):
                    self.assertEqual((repo / ("ignored" if scenario == "ignored" else "incoming")).read_text(), "preserve")


if __name__ == "__main__":
    unittest.main()

"""Read-only evidence for the existing private launcher. Never updates a checkout."""
import argparse
from pathlib import Path
import re
import subprocess

ORIGIN = "https://github.com/jjhonson/relationship-assistant.git"


def git(repo, *args):
    return subprocess.check_output(["git", "--no-optional-locks", "-c", "core.fsmonitor=false", "-C", repo, *args],
                                   stderr=subprocess.DEVNULL)


def diagnose(repo, installed, approved, candidate, *, writer_active=None):
    if not all(re.fullmatch("[0-9a-f]{40}", sha) for sha in (installed, approved, candidate)) or candidate != approved:
        return "Refused. Candidate requires an independently approved full commit."
    if writer_active:
        return "Refused. A writer is active."
    if Path(git(repo, "rev-parse", "--show-toplevel").decode().strip()).resolve() != repo.resolve():
        return "Refused. Select the checkout root."
    if git(repo, "remote", "get-url", "--all", "origin").decode().splitlines() != [ORIGIN]:
        return "Refused. Unexpected repository origin."
    if (git(repo, "symbolic-ref", "-q", "HEAD").strip() != b"refs/heads/main" or
        git(repo, "rev-parse", "HEAD").decode().strip() != installed or
        git(repo, "rev-parse", "refs/remotes/origin/main").decode().strip() != approved):
        return "Refused. Installed revision, branch or local remote-tracking revision changed."
    # No fetch. The operator independently verifies the approved remote revision.
    git(repo, "merge-base", "--is-ancestor", installed, approved)
    for marker in ("index.lock", "MERGE_HEAD", "MERGE_AUTOSTASH", "CHERRY_PICK_HEAD", "REVERT_HEAD",
                   "BISECT_START", "rebase-merge", "rebase-apply", "sequencer"):
        path = Path(git(repo, "rev-parse", "--git-path", marker).decode().strip())
        if (repo / path).exists():
            return "Refused. A Git operation is in progress."
    if git(repo, "status", "--porcelain=v1", "-z", "--untracked-files=no"):
        return "Refused. Tracked files or the index changed."
    changed = set(git(repo, "diff", "--no-renames", "--name-only", "-z", installed, approved).split(b"\0")) - {b""}
    # Include ignored files and collapsed untracked directories. Check both
    # directions for file-to-directory or directory-to-file transitions.
    for raw in git(repo, "ls-files", "--others", "--directory", "-z").split(b"\0"):
        path = raw.rstrip(b"/")
        if path and any(path == p or path.startswith(p + b"/") or p.startswith(path + b"/") for p in changed):
            return "Refused. An untracked or ignored path collides with the candidate."
    return "Git checks passed. Update withheld. Verify writer exclusion, launcher, private configuration and backup independently."


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("checkout", type=Path)
    parser.add_argument("installed", help="Expected installed full SHA")
    parser.add_argument("approved", help="Full SHA from separate owner approval")
    parser.add_argument("candidate", help="Full SHA proposed for the existing launcher")
    args = parser.parse_args()
    try:
        result = diagnose(args.checkout, args.installed, args.approved, args.candidate)
    except (ValueError, OSError, subprocess.CalledProcessError):
        result = "Refused. Checkout identity, ancestry or Git state could not be verified."
    print(result)
    # Never usable as authorization for a chained update.
    raise SystemExit(2)

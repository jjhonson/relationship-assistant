"""Exercise the Node CLI with a real synthetic PTY. Never print terminal content."""
import os
from pathlib import Path
import pty
import select
import signal
import subprocess
import sys
import tempfile
import termios
import time

root = Path(__file__).resolve().parents[2]
password = b"fictional-terminal-response-only"
env = dict(PATH=os.environ["PATH"], NODE_ENV="test", RA_STORAGE_BACKEND="supabase",
           RA_DB_OWNER_ID="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
           RA_SUPABASE_SECRET_KEY="sb_secret_fixture", RA_SUPABASE_URL="https://fictional.supabase.co")


def exercise(command, path, outcome="success"):
    master, slave = pty.openpty()
    original = termios.tcgetattr(slave)
    args = [sys.argv[1], "--import", "./scripts/test/fictional-recovery-rpc.mjs",
            "scripts/relationship-recovery.mjs", command, "--output" if command == "backup" else "--input", path]
    faults = {"kill": "RA_TEST_INTERRUPT_PUBLICATION", "damage": "RA_TEST_DAMAGE_TEMPORARY"}
    process = subprocess.Popen(args, cwd=root, stdin=slave, stdout=slave, stderr=slave,
                               env={**env, **({faults[outcome]: "1"} if outcome in faults else {})})
    transcript = bytearray()
    deadline = time.monotonic() + 15

    def receive():
        if time.monotonic() >= deadline:
            raise AssertionError("Terminal fixture timed out")
        if select.select([master], [], [], 0.1)[0]:
            transcript.extend(os.read(master, 65536))

    try:
        prompts = 2 if command == "backup" else 1
        for index in range(prompts):
            while transcript.count(b"(not echoed): ") <= index:
                receive()
            assert not termios.tcgetattr(slave)[3] & termios.ECHO, "Prompt displayed with echo enabled"
            if outcome == "cancel":
                process.send_signal(signal.SIGTERM)
                break
            os.write(master, password + b"\r")
        while process.poll() is None:
            receive()
        while select.select([master], [], [], 0)[0]:
            receive()
        assert password not in transcript, "Synthetic input became visible"
        assert termios.tcgetattr(slave) == original, "Terminal attributes were not restored"
        assert (process.returncode == 0) == (outcome == "success"), "Unexpected exit status"
        return b"verified" in transcript
    finally:
        if process.poll() is None:
            process.kill()
        process.wait()
        os.close(master)
        os.close(slave)


with tempfile.TemporaryDirectory(prefix="ra-tty-") as directory:
    folder = Path(directory)
    archive = folder / "complete.raenc"
    assert exercise("backup", archive)
    assert exercise("verify", archive)
    previous = archive.read_bytes()
    exercise("verify", archive, "cancel")
    pending = folder / "next.raenc"
    exercise("backup", pending, "damage")
    assert not pending.exists() and not list(folder.glob(".ra-backup-*"))
    exercise("backup", pending, "kill")
    assert not pending.exists()
    assert archive.read_bytes() == previous
    (stage,) = folder.glob(".ra-backup-*")
    assert stage.stat().st_mode & 0o777 == 0o700
    assert (stage / "archive").stat().st_mode & 0o777 == 0o600

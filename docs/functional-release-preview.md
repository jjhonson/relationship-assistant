# Functional reliability release preview

Use a local Mac or Linux terminal with Git, Bash, npm and Node 24. In an ordinary development clone of `jjhonson/relationship-assistant`, fetch the candidate branch. Copy the full commit printed in PR #107 into the first command. These commands use that revision even if the branch later advances.

```bash
release_commit=PASTE_FULL_COMMIT_FROM_PR_107
git fetch origin fix/positive-commitment-evidence
launcher=$(mktemp "${TMPDIR:-/tmp}/ra-launcher.XXXXXXXX")
git show "$release_commit:scripts/preview-release.sh" > "$launcher" && bash "$launcher" "$release_commit"
rm -f -- "$launcher"
```

Open `http://127.0.0.1:3002/relationships` in a private browser window on the same computer. Control+C stops the foreground server. Run the launcher again for a fresh fixture. The launcher uses a new temporary archive, locked dependencies, fictional JSON storage and the five-city offline test reference. It binds only to loopback and refuses an occupied preview port. The initial package install needs network access. Google sign-in and model keys are unnecessary.

## Browser acceptance

- **Rowan Vale**. Expand Earlier history under Connection, then Memory changes under All memories, settings and sources. The November 2 conversation established five promises. The November 4 budget decision is user-confirmed. The November 6 pasted conversation and the November 8 sent and November 10 received messages each record a separate fulfillment. Follow the original and completing source links. The saved evidence identifies the promise and dates.
- **Open commitments**. Rowan still has “Book the studio” after a summary mentioned booking and a later message only described a plan. “Send the field guide” has a new November 15 source. The earlier fulfillment remains in History. Refresh and check the counts again.
- **Quinn Reed**. Memory changes retains “Send the trail map” with outcome unknown after removal. Check that Home and Open commitments have no reminder for it. History has no removed Gmail source.
- **People and Map**. Rowan's Lives in field displays Boulder, CO. Expand it to read “Boulder, Colorado (Denver metropolitan area)” and its dated source. Filter by Boulder and switch between List and Map. Clear the filter, then ask “Who do I know within 50 miles of Denver, CO?” Rowan is the single match. The other four have unknown or unresolved coverage.
- **Evidence boundaries**. Quinn's bare Springfield needs clarification. Lane Moss retains the confirmed Denver residence and a conflicting Boston observation for review. Avery Lake has only a Denver office. Kit Finch is intentionally sparse. Check each person on a narrow viewport as well.
- **Empty results and corrections**. Search for an invented name absent from People. Clear the search. On Rowan's page, use the existing correction control on “Book the studio”, then refresh. Relaunch to return to the starting fixture.

The preview is seeded by running the reconciliation and source-removal functions on invented material. Gmail consent, duplicate imports, write conflicts and retries are exercised in mocked automated tests. Live mailbox access and live model accuracy are outside this preview.

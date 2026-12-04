# Functional reliability release preview

Paste the launch block from PR #107 into Mac Terminal. It uses the authenticated GitHub CLI and SSH identity from the existing private Codespace workflow. The block below shows how the two commands pin both the launcher and the application to the same commit.

```bash
rev=PASTE_FULL_COMMIT_FROM_PR_107
launcher=$(gh api -H 'Accept: application/vnd.github.raw+json' "repos/jjhonson/relationship-assistant/contents/scripts/preview-release-mac.sh?ref=$rev") && bash -c "$launcher" preview "$rev"
```

Keep Terminal open. When it prints the browser link, open `http://127.0.0.1:3002/relationships` in a **private window**. Control+C closes the server and Mac tunnel and removes the temporary fixture. Run the same block again to start fresh.

The launcher selects the repository's existing Codespace. If there are several, set `RA_CODESPACE` to the name used by your normal launcher. For a custom SSH identity, set `RA_CODESPACE_SSH_KEY` to its existing path. The Mac needs only the tools used for that workflow. The Codespace needs Git, Bash, npm and network access to GitHub and the public npm registry.

The SSH tunnel binds to Mac loopback port 3002. The server uses Codespace loopback port 3002. An occupied port makes startup fail. The launcher checks Codespace port visibility before and after startup and accepts private or unlisted ports. It fetches the revision into a fresh temporary directory. The fictional app runs with its own home, storage, npm cache, locked dependencies and five-city offline reference. A Codespace with a different Node major gets a temporary Node 24 runtime inside that directory.

## Browser acceptance

- **Rowan Vale**. Expand Earlier history under Connection, then Memory changes under All memories, settings and sources. The November 2 conversation established five promises. The November 4 budget decision is user-confirmed. The November 6 pasted conversation and the November 8 sent and November 10 received messages each record a separate fulfillment. Follow the original and completing source links. The saved evidence identifies the promise and dates.
- **Open commitments**. Rowan still has “Book the studio” after a summary mentioned booking and a later message only described a plan. “Send the field guide” has a new November 15 source. The earlier fulfillment remains in History. Refresh and check the counts again.
- **Quinn Reed**. In Memory changes, “Send the trail map” remains unknown after Gmail removal. “Return the compass” is complete again, supported by the November 1 promise and the November 12 pasted report. Open both source links. Neither promise appears in Open commitments or as a Home reminder. The removed messages are absent from History.
- **People and Map**. Rowan's Lives in field displays Boulder, CO. Expand it to read “Boulder, Colorado (Denver metropolitan area)” and its dated source. Filter by Boulder and switch between List and Map. Clear the filter, then ask “Who do I know within 50 miles of Denver, CO?” Rowan is the single match. The other four have unknown or unresolved coverage.
- **Evidence boundaries**. Quinn's bare Springfield needs clarification. Lane Moss retains the confirmed Denver residence and a conflicting Boston observation for review. Avery Lake has only a Denver office. Kit Finch is intentionally sparse. Check each person on a narrow viewport as well.
- **Empty results and corrections**. Search for an invented name absent from People. Clear the search. On Rowan's page, use the existing correction control on “Book the studio”, then refresh. Relaunch to return to the starting fixture.

The preview is seeded by running the reconciliation and source-removal functions on invented material. Gmail consent, duplicate imports, write conflicts and retries are exercised in mocked automated tests. Live mailbox access and live model accuracy are outside this preview.

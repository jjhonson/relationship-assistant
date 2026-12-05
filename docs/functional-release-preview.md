# Functional reliability release preview

## Conversational candidate

Use the **full candidate SHA in the draft PR handoff**. From a local clone on a Mac or Linux computer, run the block below after setting `rev` to that SHA. It starts a temporary fictional JSON app on loopback port 3002. It requires Git, Bash and npm. Open Home in a private window. Control+C stops the server and removes the temporary fixture.

```bash
rev=PASTE_FULL_CANDIDATE_SHA
git fetch origin feature/conversational-agent &&
launcher=$(mktemp) &&
git show "$rev:scripts/preview-release.sh" > "$launcher" &&
bash "$launcher" "$rev"
```

Open `http://127.0.0.1:3002/`. The underlying release runner is shared with the existing Mac SSH launcher. The local command uses no Codespace. Startup installs locked dependencies and seeds five fictional people in a fresh directory with five offline cities. Its app environment has no provider credentials.

### Acceptance checklist

1. **Create and continue.** From quiet space on Home, choose **Add someone**, enter `Rory Lake`, then reply `At the museum workshop.` Open the receipt. The record has shared history and no invented last-contact date. Typing `I plan to meet Kim Stone tomorrow` also creates a pre-encounter record.
2. **Save a meeting.** Paste the three lines below on Home. Use a date in the past for simulations. Confirm creating the named person if new. Assign **Room West** to yourself. Inspect the saved date, spouse and source. Repeat with the same date, person and speaker assignment. Check that only one conversation exists. Try a question about the spouse, a different open person, an impossible date, and a third speaker.
3. **Notice a reason.** The conditional promise below produces no immediate obligation. In this person’s conversation, submit `I accepted a new role today.` once. On Home, inspect the two dates and sources. Dismiss the suggestion and undo. It offers no Done action. Remove the intention in Moments and check Home again. A new role reported on an unrelated person’s page gives no suggestion.
4. **Prepare and find experience.** Ask `Prepare for a conversation with Rowan Vale` and open a supporting memory. From general Home, ask `Who has acquisition integration experience?`, then `Only leaders`. Rowan has recorded leadership and Avery has adjacent experience. Inspect the dates and sources. Browse Kit’s sparse record and the People List, Map and radius filters.
5. **Keep context private.** Save your own moment with its optional link. Toggle private consideration and inspect an attributed item under **Your world**. Expand Home, start an unfinished draft, navigate to a person and back, and resume it. Shift+Enter adds a line. Reload ends the dialogue while the saved records remain. Try a text file and an unsupported attachment at 390px. Image interpretation and Gmail import need their existing approved provider configurations and are unavailable in this isolated preview.

```text
Here’s my November 11 conversation with Ari Reed
Speaker 1: My spouse’s name is Ellis.
Room West: I’ll let you know if I accept a new role.
```

Fictional offline meeting capture recognizes simple two-speaker introductory frames and a limited set of direct statements, such as family names, work projects and first-person interests. Unrecognized details may be omitted. No model assesses the input in the launchable preview. Saved employers, titles and acquisition-integration projects are searchable. There is no general semantic expertise search. The role update case uses a separately reported event on the same person’s page and an earlier attributable intention. It stays eligible for 14 days, subject to correction, dismissal, or evidence the user already told that person.

## Earlier reliability release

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

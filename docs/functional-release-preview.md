# Functional reliability release preview

## Conversational candidate

Use Mac Terminal and the GitHub CLI from the existing private SSH workflow. Copy the pinned command from the [draft PR](https://github.com/jjhonson/relationship-assistant/pull/108), or set `rev` below to its full candidate SHA. The Mac uses its existing SSH identity and needs no Node installation.

```bash
rev=PASTE_FULL_CANDIDATE_SHA
launcher=$(gh api -H 'Accept: application/vnd.github.raw+json' "repos/jjhonson/relationship-assistant/contents/scripts/preview-release-mac.sh?ref=$rev") &&
  bash -c "$launcher" preview "$rev"
```

Wait for the launcher to report readiness. Open Home at `http://127.0.0.1:3002/` in a private browser window. Control+C closes the tunnel and disposable fictional dataset. The launcher checks port privacy and binds both ends to loopback.

### Acceptance checklist

1. **Capture a meeting.** Paste the fictional copy below on Home. The introduction supplies Ari’s name and November 11. Confirm creating Ari if new, then select **Room West** as your label. Ask “What is their spouse’s name?” and inspect the source. Repeat the same copy and assignment to check the single meeting. On another person’s page the same introduction must stop. Try a future date, a third speaker, or a second transcript section.
2. **Check one event across people.** Go to general Home using **Leave person context** after a person-specific save. Paste the same example with `Bea Shore` in place of `Ari Reed`. Confirm the participant and map the labels again. Neither intention creates a commitment. On general Home submit `I just accepted the job offer.` once. Inspect Ari’s and Bea’s suggestions. Each has a different dated intention and the same role-update source in Moments. Dismiss one, undo, then remove that person’s intention in **Your world**. Retract the event in **Role updates** to clear the remaining suggestion.
3. **Keep private writing private.** Relaunch the fixture or use a fresh intention. On Moments submit `I accepted a new position today.` with the role-update box unchecked. It saves as a personal moment. A separate explicit submission with **Record this role update for Home suggestions** checked can match earlier intentions. A hypothetical or quotation produces no event.
4. **Use the conversation on two widths.** Expand Home. Type `Can you help me get ready for my next chat?`, then `Rowan Vale`. Compare the response with the preparation starter. Inspect the dated evidence. Check that each reply follows a labelled user turn, a transcript or photo gets only a material label, and private notes stay out of the conversation history. Leave an unsent draft, visit a person, return and resume. Reload clears the working dialogue. Repeat at 390px, including a text attachment and Shift+Enter.
5. **Browse and narrow.** Compare the rich Rowan and sparse Kit Finch overviews. Check name, contact details, recent history, and links to sources. On general Home ask `Who has acquisition integration experience?`, then `Only leaders`. Rowan has recorded leadership and Avery has adjacent experience. Browse People’s List, Map and radius filters. The Home starters remain short text buttons. On a person page the scoped composer sits above the overview. Detailed history, evidence and corrections remain available below it.

```text
Here’s a November 11th chat with Ari Reed.
Meeting Title: Fictional studio visit
Date: Nov. 11
Transcript:
Speaker 1:
My spouse’s name is Ellis.

I enjoy making
ceramic bowls.
Room West:
I’ll let you know if I accept a new role.
```

Use a past meeting date when simulating on a different calendar day. Older dates without a year and conflicting dates require confirmation. The fictional preview uses local matching for supported statements and explicit speaker assignments. It can omit unrecognized details. Ambiguous boundaries or multiple meetings stay in the draft. Network search supports saved employers, titles and acquisition-integration experience. Role acceptance is the only proactive event. Matching uses earlier attributable saved intentions, remains eligible for 14 days, and initiates no outreach. Personal Moments are separate from these structured role updates. Image interpretation and Gmail import require their existing approved provider configurations and are unavailable in this preview.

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

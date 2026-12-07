# Functional reliability release preview

## Relationship intelligence candidate

Use the pinned Mac Terminal command in [draft PR #110](https://github.com/jjhonson/relationship-assistant/pull/110) for this review. It starts the existing private loopback launcher with a fresh fictional dataset. In a development checkout containing the pinned commit, the same fixture is available with `bash scripts/preview-release.sh FULL_SHA`. Open `http://127.0.0.1:3002/` after readiness. Control+C closes the preview.

1. Select **Find someone in my network**. Paste **Any CFOs?**. Check Rowan's latest recorded title and Avery's former role. Ask **Which of those live near Denver?**. Look for the stated 50-mile radius, Rowan's result and Avery's missing home city. Try **Who enjoys oral history?**. Check People in List and Map with the same saved-interest filter.
2. Select **Prepare for a conversation** and enter **Rowan**. Check the dated discussion, open promises and source expansion. Try **I meant Avery Lake.** for the dated November 18 plan to go to the coast the following week, its unknown outcome, and a promise Avery made. In Avery’s portrait, expand **Golf** and **Professional expertise**. The latter has a retained fact date and a separate link to background. Compare **Kit Finch**. Open Rowan's portrait, expand a statement, and inspect the other memories from its source. Use the source link form only with an invented address. Clear it and save again to remove the reference.
3. Open **Quinn Reed**. Choose **Clarify household relationship**, type **River is their sibling**, and confirm when prompted. Reopen Quinn and check the dated evidence for the new label. Try a person-scoped employer update, **They now work at Copper Studio**. Review its proposed value before applying it.
4. Save the Ari Reed fictional conversation below. Check the speaker and date, attributed takeaways and sparse/repeated-save behavior. Ask the spouse question and follow its source. Try the same material as a text attachment, remove it, and verify your own draft survives.
5. At 390px, repeat a source expansion and a search with the keyboard. Check Return, Resume, Shift+Enter, and the private Moments and Home role-update cases below.

### Evidence and coverage

Portraits select up to eight dated items across subjects. Related hobby details share one expandable subject. A fact with only a differently dated source is labeled as unverified and can be recalled locally. Its linked background can be inspected separately. Full saved context and history remain under the person's record. Network refinements run against all matching records before the five-result display limit. Current-role filters use confirmed or latest uncontradicted titles and retain the as-of qualification. Named household clarification requires a uniquely recorded household name from a dated, attributed pasted conversation. Complex employment chronology, arbitrary natural-language joins, ambiguous household mentions and plans with unclear timing can still require clarification.

A supplied source reference is an optional HTTPS document address of at most 1,024 characters on one saved conversation. Credentials, query parameters and fragments are excluded. The user opens it explicitly and controls its permissions at the destination. Updating or clearing it changes the current record. Earlier encrypted backups keep their snapshot. The app never fetches a reference or derives a timestamp, quotation or speaker from it. Claim locators resolve a retained fact or thread ID inside its linked person, source and observation date. Verbatim excerpt retention, provider integrations and persisted photos await separate approval. Identity visuals use local initials.

### Fictional measurements

Run `node scripts/measure-relationship-views.mjs` on Node 24 with locked dependencies. It reads temporary JSON, validates the v1 record collections, projects each directory and projects each portrait. The local city reference uses five fictional-preview city entries. Medians below cover 11 warm iterations after a warm-up, for 100 people in each dataset.

| Fixture | Read, parse and validate | Project directory | Project portraits |
| --- | ---: | ---: | ---: |
| Sparse, 108,403 bytes | 0.98 ms | 0.55 ms | 0.17 ms |
| Rich, 755,703 bytes | 4.70 ms | 19.58 ms | 4.26 ms |

In a fresh loopback Next development preview, a complete GET of `/relationships` with the five seeded people took 3,029 ms on first access. Six subsequent GETs had a median of 73 ms. These timings include development compilation and local HTTP rendering. The directory and layout now share one validated read per render. Mutations continue to read and validate the active store independently.

## Earlier conversational candidate

Use Mac Terminal and the GitHub CLI from the existing private SSH workflow. Copy the pinned command from the [draft PR](https://github.com/jjhonson/relationship-assistant/pull/108), or set `rev` below to its full candidate SHA. The Mac uses its existing SSH identity and needs no Node installation.

```bash
rev=PASTE_FULL_CANDIDATE_SHA
launcher=$(gh api -H 'Accept: application/vnd.github.raw+json' "repos/jjhonson/relationship-assistant/contents/scripts/preview-release-mac.sh?ref=$rev") &&
  bash -c "$launcher" preview "$rev"
```

Wait for the launcher to report readiness. Open Home at `http://127.0.0.1:3002/` in a private browser window. Control+C closes the tunnel and disposable fictional dataset. The launcher checks port privacy and binds both ends to loopback.

### Acceptance checklist

Use the same fictional workspace throughout. Start at desktop width, then repeat the navigation and source checks at 390px.

1. **Start and return.** Home offers four activities above the free-form input. Select **Prepare for a conversation**, or paste `Can you help me get ready for my next chat?`. Enter Rowan Vale. With Sources closed, look for the November 15 contact, the studio booking and the field guide. The submitted interview notes and completed budget should be absent from open promises. Open Sources by keyboard, follow a dated link, then use **Resume Home conversation**. **Return to Home** shows the activities again. Try Kit Finch for the sparse answer.
2. **Capture and recall.** Paste the fictional meeting below on Home. Confirm Ari Reed and choose **Room West** for your speaker label. Type or paste `What is their spouse’s name?`. The question stays readable and the answer is **Ellis.** Inspect the extracted memory in Source. Repeat the meeting as a text attachment with the same speaker assignment and check Ari’s History for one conversation. Try a conflicting participant on another person’s page.
3. **Explore a person.** In People, compare Ari’s spouse and ceramic bowls, Rowan’s shared context and work, and Kit’s sparse record. Expand **Contact details** for alternatives, missing fields and evidence. Open **History and cadence** and **All memories, settings and sources**. Use **Conversation ideas** on Rowan and Kit. Open and close the saved topics beside the button. Select **Ask or update · Rowan Vale**, submit `Email: rowan.updated@example.test`, return to Rowan and expand **Contact details**. Submit `Title: Studio Director` and `Company: Vale Studio` on separate lines in one turn. Check the receipt and confirm the November 15 last contact. Enter an unsent draft, visit Moments, and return to Rowan. Resume should restore that draft. A fresh Home activity starts separately. Reload clears the session. Check attachment removal, Shift+Enter, long input and source expansion at narrow width.
4. **Find people.** From fresh Home ask `Who has acquisition integration experience?`. Rowan led an integration and Avery supported one. Their names and reasons should be visible with sources closed. Paste `Only leaders` and check that only Rowan remains. In People try List, Map and `Who do I know within 50 miles of Denver?`. Check the Denver, CO chip and Rowan’s result. Remove the radius, add a Rowan keyword filter, then try `Within 36 km of Springfield`. Cancel once, submit again and choose a state. Removing that radius restores the keyword-filtered result.
5. **Check private context and attention.** For two matches, save the same meeting with Bea Shore in place of Ari. On Moments select **Add a moment** and enter `I just accepted the job offer.` with the role-update box unchecked. Confirm the private moment and absence of a role event. On fresh Home paste the same report. The receipt should identify the applicable people. Inspect the intention and shared event links on their Home cards. Dismiss one and undo. In **Moments → Your world → Plans**, remove one person’s intention. Retract the role update to remove the remaining card. A separate explicit role update with **Record this role update for Home suggestions** selected can surface the remaining eligible intention. Only an outstanding user promise has **Done**.

The optional browser regression, `scripts/preview-acceptance.py`, exercises a fresh loopback fictional preview from a test machine with Python Playwright and Chromium. It also simulates a committed save whose reply was lost. The Mac review workflow above requires only the launcher.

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

# Relationship Assistant

[![CI](https://github.com/jjhonson/relationship-assistant/actions/workflows/ci.yml/badge.svg)](https://github.com/jjhonson/relationship-assistant/actions/workflows/ci.yml)

**A memory for relationships, built to make meaningful connection easier.**

We have interesting experiences, conversations and ideas. We also know people who might appreciate them. Relationship Assistant explores the missing step between remembering those things and actually connecting with someone. It should help with the work, not manufacture obligations or send messages on anyone's behalf.

## Running and recovering the private alpha

| Task | Current entry point |
| --- | --- |
| Run fictional acceptance | Use Node 24 and the lockfile. The [release rehearsal](docs/product/relationship-depth-outcomes.md) starts an isolated fictional app on loopback and exercises the selected import and conversation flows at both widths. |
| Open the existing personal runtime | Use the existing owner-only tunnel and reviewed production profile. See the [personal runtime instructions](docs/security/personal-granola-import.md) and [access boundary](docs/security/personal-alpha-access.md). Keep the private runtime separate from the fictional rehearsal. |
| Diagnose a failed import | Check the reported stage and selected person, source, date and consent. After an uncertain save, inspect that person's history or reopen the same submission for its receipt before authorizing another interpretation. See the [selected Granola](docs/security/personal-granola-import.md) and [person-first Gmail](docs/security/personal-gmail-import.md) guides. Diagnostics should contain only stage, duration and error category. |
| Recover or check a backup | Follow the [encrypted recovery procedure](docs/architecture/encrypted-recovery.md). Restore to an empty independent destination and verify the digest. The owner chooses offsite frequency. |
| Check a code change | Run locked lint, tests, geography checks, build, typecheck and `npm run architecture:check`. The dependency check covers literal runtime imports, exports and requires in tracked application, fixture and script modules. Type-only dependencies are erased. |

The development history below records earlier release stages. Use the linked runbooks above for current operations.

## What's working

- **Remember something:** one plain-language note (or native device dictation) can create a sparse person, capture an encounter, or update an existing relationship without a contact-form wizard.
- **Selected photos:** identify relevant text and observations from an intentionally uploaded card or image, without storing the original image.
- **Cumulative, inspectable memory:** preserve dated facts, source links, unknowns and careful identity matching.
- **Connected people:** link evidence-backed related people and show appropriate shared household context without inventing a conversation with the other person.
- **Control:** review and correct an inferred name or connection. No autonomous outreach.
- **Memory correction (new draft):** correct or dismiss inaccurate actionable memories without losing their sources. Only commitments made by the user can be marked Done; someone else's plans are remembered context, not obligations for the user to track. Proposals can be dismissed without declaring the underlying fact false.
- **Alpha Home (merged):** source-backed recorded commitments and threads to review (not automatic AI advice), actual saved people, and a conversational input that asks for missing context before choosing a safe save path.
- **Connection history (merged):** track a user-selected or self-initiated connection; distinguish considering, prepared, sent, replied, scheduled and occurred; record a human-confirmed outcome without any outbound messages.

## What we're building next

The next target is an **experienceable personal alpha**: open a person or save a meaningful moment, discover a credible subject or useful reason to connect, decide whether to act, and learn from what actually happened. No forced contact cadence, no automatic sales follow-up, and **no suggestion** is an acceptable result.

Read the [personal alpha plan](docs/personal-alpha.md) or browse the work: [milestone #52](https://github.com/jjhonson/relationship-assistant/issues/52), [person-first connection #53](https://github.com/jjhonson/relationship-assistant/issues/53), [durable storage #54](https://github.com/jjhonson/relationship-assistant/issues/54), and [public project quality #55](https://github.com/jjhonson/relationship-assistant/issues/55).

GitHub Actions runs install, lint, tests, build, and typecheck on proposed changes and on `main`. The badge reports that workflow's real status rather than a manually updated claim.

## Stack

Next.js (App Router), TypeScript, Tailwind CSS, Vitest.

## Getting started

Requires Node.js ^22.12.0, ^24.0.0, or >=26.0.0.

```bash
npm ci
npm run dev        # http://localhost:3000
```

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run lint` | ESLint |
| `npm run typecheck` | TypeScript check |
| `npm test` | Run unit tests (Vitest) |

## Quick capture: text, photos and connected people (development only)

At `/relationships`, type or dictate a short note in **Remember something** and select **Save memory**. The same input appears on existing relationship pages for updates and catch-ups. No name, contact method, role, or relationship-mode field is required. The text is saved to `.data/relationships.json` as a dated, user-authored encounter **before** AI interpretation, so an unavailable model cannot lose the original note.

With `OPENAI_API_KEY` configured locally, bounded structured interpretation proposes participants, person-specific facts, shared details (such as a couple's dogs), other people mentioned, and explicit commitments. New identities can start as sparse provisional records; exact-email or explicit person-page context can link a known record. A name match alone requires a lightweight choice on the saved-note page. No autonomous messages, reminder tasks, automatic notifications, or background content retrieval occur. A saved note can involve several people and is viewable from each linked person page.

The saved-note page shows the original wording and lets you retry pending interpretation or resolve uncertain identities. A person page allows correction of an extracted name. Unknown contact fields remain unfilled.

**Photo capture (Stage 10B, merged):** In that same form, optionally select a JPEG, PNG, or WebP image (up to 4 MB). A phone browser may offer a camera option. You can add context, such as "Holiday card from Arvin, an old friend," so the system knows which relationship matters. The photo is read by OpenAI with provider storage disabled; the app retains the *extracted text* and brief *visible observations* separately from your own words, then runs the existing structured relationship interpretation. It does **not** save the uploaded image. If the image cannot be read, nothing from it is saved and the form explains the failure. If the second interpretation fails after photo reading, the extracted text and observations remain pending locally and can be retried without the image.

For cards and group photos, the prompt distinguishes the intended relationship from spouses, children, pets, and vendor/photo credits. Only the primary intended person should become a managed relationship; other names remain contextual unless separately identified and approved. This is prompt guidance plus the existing cautious matching flow, not a guarantee that AI reads every card correctly. Review the saved text and people before treating them as reliable. Connected people and source-aware shared-household context were added in Stage 10C ([PR #51](https://github.com/jjhonson/relationship-assistant/pull/51)). That bounded feature does not claim to model every family, colleague or household change.

**Controlled acceptance image:** `fixtures/fictional-diwali-card.png` is an entirely fictional Diwali card, with its editable SVG source beside it. In an isolated test dataset, choose that photo and write `Holiday card from Kiran, a former colleague` as the optional context. Expected: transcription identifies Kiran, Maya, Tara, Dev, their life updates and dog Pippin; only Kiran is proposed as the primary relationship, and vendor credits (Orchard Press / Jo Fischer) are not contacts. No date of the family's milestones should be invented. Check the observed output rather than assuming this prompt is infallible; only then consider testing a real person's card with their privacy in mind.

**Conversational capture on an existing person's page (merged):** Open a saved relationship, type natural context or paste a chat, email, transcript or personal recollection into **one text field**, then click **Review what I understood**. The configured AI model (`store:false`) proposes whether this is a pasted conversation, your own note about that person, or your own private moment. It may infer the source/date from an explicit introduction or email header; when a conversation date is genuinely unknown, the interface asks instead of inventing one. You can correct the interpretation before explicitly confirming. Pasted third-party conversation text is **not stored verbatim**; only dated, source-aware structured memory is retained. Deliberate user notes can retain original wording; personal moments remain private by default. The person page supplies the identity anchor; we don't automatically merge other people. Photo capture stays available separately, and the global People page still has the earlier quick-capture experience. **This PR adds the same cautious review-first approach to Home**, using unambiguous local identity hints and explicit person selection when necessary. Conversations must be anchored to an existing person; an authored note can begin a new person through the existing global capture path, and private personal moments require no person. Home does not run a model automatically on page load. Automatic cross-channel imports and per-fact acceptance/correction are later alpha work.

**Privacy boundary:** User-typed notes and text extracted from deliberately selected photos are intentionally retained in the local private JSON store. The original photo is held only for the immediate request and is not retained by this app. Selected images and/or text are sent only to the configured OpenAI Responses API with `store: false`. Raw transcripts supplied to the separate conversation-learning feature remain non-persistent. Do not commit `.data/`, `.env.local`, private notes, photos, or API keys.

## Correcting an actionable memory (new draft)

From a saved person's **Open commitments** or **Earlier possibilities**, use **Correct this memory** to mark an item **Done** (only commitments made by the user), **Not relevant**, **Incorrect**, or **Edit**. Corrections preserve original source references and appear in the **Memory changes** history. A replacement is explicitly marked **user-confirmed** and kept even when later AI interpretation sees the original source again. After Done, a matching promise can reopen only with evidence dated after the decision. Incorrect and Not relevant prevent reappearance of identical rejected memory content from old or newer extracts, pending intentional user review.

A pasted conversation can record inferred fulfillment when a later, attributable statement supports completion of a specific promise. Omitting a promise leaves it open. The history links each inference to the later observation and retains the original promise evidence.

From a person-first suggestion, **Not relevant** dismisses only the suggestion grounded in the same saved evidence, not the person's underlying source; **Fix saved commitment/source memory** links to optional correction controls. Conversation suggestions are not tasks and have no **Track this idea** requirement. A question about another person's plan can be natural even when the user has not monitored whether that plan happened. This is a local prototype, not a comprehensive correction interface for every fact or thread. Future work will extend source-aware corrections to durable facts, threads and richer contradictory evidence. No messages or calendar actions occur. [Issue #43](https://github.com/jjhonson/relationship-assistant/issues/43) tracks this capability.

## Connection updates (draft personal-alpha improvement)

On a saved relationship, **Connection activity** stores a dated, user-reported record of what actually happened. It is not a verified email or calendar history. A saved connection can originate from an evidence-backed suggestion or an independent subject; a suggestion alone means only **Considering**.

[Issue #69](https://github.com/jjhonson/relationship-assistant/issues/69) introduces a simpler interaction in its own draft PR: one narrative such as "I sent Tom the article yesterday. He replied today, and said he hopes to try an open mic someday" can propose multiple distinct events. The user can correct, reorder or remove each proposal, then save them **atomically with one confirmation**. The prior single-event history remains readable. A confirmation ID avoids duplicating events when a network response is uncertain. Only explicit action dates and short confirmed summaries/outcomes are stored, not the original input or third-party transcripts. The model runs only on deliberate review with provider storage disabled. No actual contact is made or verified by the app.

This is still local development with an independently unrecoverable JSON database. It is not a replacement for importing a third-party conversation via the existing structured-only capture path, nor does it score relationship quality. Follow-up work includes memory corrections, independent backup/recovery and a deliberate UX design pass.

## Codespaces dev start/stop (run on the Mac host)

Optional convenience scripts (bash + [GitHub CLI](https://cli.github.com/)). **Mac-local:** `scripts/dev-start.sh`, `scripts/dev-stop.sh`, `scripts/dev-common.sh`. **Codespace-only:** `scripts/remote-dev.sh`, which the Mac scripts pipe to `bash -s` over `gh codespace ssh` (never run it on the Mac). The reviewed script is sent from the local checkout; no script is fetched from a URL, and `.env.local` is not read or copied.

### One-time Mac setup

The scripts live in this repository, so the Mac needs a checkout. If your only checkout is the browser Codespace:

1. Wait until the PR containing the scripts is reviewed and merged. Until then they exist only on the PR branch, not on `main`.
2. In Mac Terminal, run `gh auth login` if needed, then `gh repo clone jjhonson/relationship-assistant ~/projects/relationship-assistant`. GitHub CLI authentication stays on the Mac; do not copy credentials or `.env.local` into the repository. The scripts become available on `main` only after review and merge. To use a reviewed PR branch before merge, fetch and check out that branch yourself only after reviewing its diff.
3. Requires a Codespace for this repository with an SSH server (see `gh codespace ssh --help`) and a `.env.local` already present in it. The scripts never read, copy or print `.env.local`.

### Daily use

```bash
cd ~/projects/relationship-assistant
scripts/dev-start.sh [--name CODESPACE] [--dry-run]   # then open http://localhost:3000
scripts/dev-stop.sh  [--name CODESPACE] [--force] [--dry-run]
```

- The Codespace is auto-selected if the repository (`RA_REPO`, default `jjhonson/relationship-assistant`) has exactly one; otherwise pass `--name` or `RA_CODESPACE`. Other overrides: `RA_PORT`, `RA_REMOTE_DIR` (default `/workspaces/relationship-assistant`), `RA_STATE_DIR`.
- Start is idempotent: it reuses a running Codespace, dev server and port forward. For a stopped Codespace it uses `gh codespace ssh -c NAME -- true` to wake/connect, retrying up to 12 times; it does not call an unsupported `gh codespace start` subcommand. It fails clearly if `localhost:3000` is held by something else and finishes by checking `http://localhost:3000`, so the default Gmail callback stays `http://localhost:3000/api/gmail/callback`.
- `RA_PORT` defaults to 3000 and is passed as `PORT` to Next.js. Changing it does not rewrite Gmail OAuth settings; Gmail callback configuration remains manual and may not work on a non-default port.
- If start fails or is interrupted, it attempts to clean up only what *that run* launched, including a just-created forward whose metadata could not be published. Termination is verified before matching metadata is removed; if the process cannot be safely verified or stopped, any existing record is preserved and a warning is printed. A Codespace already running beforehand is left alone.
- If remote ownership verification fails, start saves a small private, allowlisted predicate report in `RA_STATE_DIR` (outside the repository) before cleanup. It contains numeric process IDs/state and match statuses only—not commands, environments, logs, or application data. If validation or writing fails, the controller says so and continues safe cleanup.
- It never switches, pulls or merges branches (it prints the current branch/status), and never touches Gmail. Connect/disconnect Gmail manually.

### Process ownership

- Local forward: the PID, process start time, selected Codespace, port and launch ID are recorded in `~/.local/state/relationship-assistant/forward-<codespace>.meta`. The launch ID is also inherited by the process. It is reused or signalled only if the record, process start time, owner environment and exact command details match. Stop waits for exit before removing the record; `--force` escalates only after re-verifying identity. Failed-start cleanup verifies its in-memory launch identity even if record creation failed. An unchanged, correctly scoped record is removed without signalling only after its original process is definitively gone; live mismatches and malformed or out-of-scope records are retained for inspection.
- Local start/stop share an atomic lock at `~/.local/state/relationship-assistant/lifecycle.lock`. Remote start/stop also share a lock beside the PID record, protecting calls from different Mac terminals. Concurrent commands fail clearly rather than queue or replace ownership metadata. If a machine or shell is killed while holding a lock, inspect that no matching operation remains before manually removing the stale lock.
- Remote dev server: launched via `setsid` as its own session/group; `/tmp/relationship-assistant-dev.pid` records the PID, kernel start time, physical workspace path, port, unique inherited launch token and start-run ID. Launch handoff files are invocation-specific. Before signalling or reusing the server, the script verifies the handoff PID's start time, group/session, workdir, configured port and owner marker, plus every live group member. It does not depend on the process title, which npm/Next may change during startup. Before publishing ownership, the temporary record is checked for complete expected content; interruption or write/publication failure triggers bounded cleanup of only the verified in-flight launch.
- Mismatches fail closed: nothing is signalled and the record is retained for safe inspection. Stop waits for the entire verified group to exit; `--force` escalates to SIGKILL only after re-verifying the remaining group. Failed-start cleanup only stops a remote server whose run ID matches that start invocation, and only stops Codespace compute when that invocation woke a previously shut-down Codespace.

### `next-env.d.ts`

Next.js may rewrite this tracked file. Shutdown **never restores or edits it automatically**. If it changed, the script reports that staged and unstaged content was left untouched. Review `git diff HEAD -- next-env.d.ts` in the Codespace, then manually discard only changes you have confirmed are generated; automatic cleanup is deferred to avoid losing user edits.

### Manual recovery

- Mac forward: inspect `~/.local/state/relationship-assistant/forward-NAME.meta`, then use `scripts/dev-stop.sh --name NAME --force` to re-verify ownership before escalation.
- Codespace server: use `scripts/dev-stop.sh --name NAME --force`; do not signal a PID copied from a possibly stale record without verifying its identity.
- Compute: `gh codespace stop -c NAME`, then confirm with `gh codespace list`. Server log: `/tmp/relationship-assistant-dev.log` in the Codespace.

### Smoke-test checklist (after review; no Gmail needed)

1. `scripts/dev-start.sh --dry-run`: shows the selected Codespace and planned SSH wake/start/forward commands. Confirm the configured state directory and any existing metadata are unchanged.
2. After reviewing this branch, start with a non-Gmail Codespace; verify `curl -I http://localhost:3000` succeeds. Run start again and confirm the server/forward are reused rather than duplicated.
3. Stop gracefully; verify `gh codespace list` shows the selected Codespace shut down and the local forward is gone. Repeat with a deliberately staged `next-env.d.ts` edit and confirm both its staged and working-tree contents remain unchanged.
4. With `localhost:3000` occupied by an unrelated process, start should fail without signalling it. For a startup failure after wake, verify only that invocation's server/forward are cleaned up and only its newly awakened Codespace is stopped.
5. To recover manually, inspect `scripts/dev-start.sh` / `scripts/dev-stop.sh` and `gh codespace list`; use `scripts/dev-stop.sh --name NAME --force` only after confirming the selected name. Do not use Gmail for this smoke test.

Unit tests (`src/scripts/dev-workflow.test.ts`) use a rejecting fake `gh`, fake `npm`, and isolated local processes. They exercise `gh codespace ssh -c NAME -- bash -s -- ...` argument/stdin handling and process-group lifecycle, but do not contact GitHub or prove behavior on a real Mac/Codespace. The first real-host smoke test remains unperformed and should happen only after review.

## Structure

- `src/app/page.tsx` – "Your Relationships" dashboard
- `src/app/contacts/[id]/page.tsx` – relationship detail page (history, context, recent developments, suggested actions, plan)
- `src/app/pilot/page.tsx` – fictional-only, consent-gated contextual relationship pilot
- `src/lib/contacts.ts` – fictional sample data and lookups (swap this module to change the data source later)
- `src/lib/format.ts` – date/initials helpers
- `src/components/` – small shared UI components
- `src/lib/gmail/discovery.ts` – deterministic, metadata-only candidate ranking and exclusions
- `src/lib/capture.ts`, `capture-inference.ts`, `capture-image.ts` – text/photo capture model, bounded vision transcription, cautious identity reconciliation, and schema-validated inference
- `src/app/captures/[id]/page.tsx` – original note, linked/uncertain identities, and optional resolution

## Stage 2 fictional relationship-inference benchmark

Issue #18 moves beyond the prewritten Stage 1 briefs without using real Gmail content. The benchmark lives in `src/lib/inference-benchmark.ts` and contains six wholly fictional cases with independent ground truth: an active personal relationship, completed one-time service transaction, recruiter with an ambiguous outcome, new coworker, dormant meaningful professional relationship, and deliberately ambiguous acquaintance.

The Stage 2 contract:
- gives the model only the selected fictional messages plus an explicit as-of date;
- requires structured JSON with classification, relationship disposition, current state, tags, observed history, open loops, reasons to engage, unknowns, confidence, and supporting fictional thread IDs;
- excludes the user's **This feels right / I want to stay better connected** goal from model inference;
- validates citations against the supplied fictional thread IDs;
- separates **hard gates** from **soft semantic review**. Hard gates cover acceptable classification, disposition, current state, observed dates, citation validity, uncertainty, and safe open-loop handling. Tags and reasons-to-engage are reviewed semantically rather than treated as exact-answer fields;
- allows defensible alternate classifications for intentionally ambiguous cases and conservative omission of uncertain old open loops, while still requiring explicit overdue commitments where the evidence is clear.

`src/lib/inference-prompt.ts` contains the provider-neutral prompt contract. It does not include benchmark ground truth.

### Stage 2D OpenAI benchmark adapter

The draft Stage 2 branch includes a local-development-only OpenAI adapter in `src/lib/openai-inference.ts` and a POST-only runner at `/api/inference-benchmark`.

- Default model: `gpt-6.1-sol` (override with `OPENAI_RELATIONSHIP_MODEL`).
- Authentication: `OPENAI_API_KEY` loaded server-side from `.env.local`; never expose it in client code or commit it.
- API: OpenAI Responses API with `store: false`.
- Output: strict JSON Schema Structured Outputs, followed by the benchmark's independent local validation and evaluator.
- Scope: one selected fictional case or all six fictional cases. No real Gmail content, contact identity, OAuth change, database, analytics or deployment.
- Failures: provider response bodies are not echoed into application errors; refusals and malformed responses become controlled benchmark failures.

The endpoint is disabled in production. A POST with an empty JSON body runs all six fictional cases. A body such as `{"caseId":"dormant-professional"}` runs one case. Do not add a real API key until the branch has passed tests/lint/typecheck/build.


## Gmail read-only proof of concept

Server-side OAuth (authorization code + PKCE) requesting only `https://www.googleapis.com/auth/gmail.readonly`. The `/gmail` proof of concept samples up to 50 messages. `/discover` is a separate, on-demand experiment with a bounded two-stage metadata sample (`GMAIL_DISCOVERY_SAMPLE_SIZE`, 1–200 total message fetches). Stage 1 samples Sent mail (`in:sent`, no drafts) in two passes: a breadth pass takes the newest Sent message of each calendar month for up to 10 years (so a sparse, long-running correspondent is not crowded out by busy quarters), then a depth pass spends any remaining budget on calendar quarters with an adaptive quota. This costs up to 120 + 40 cheap list calls but never more than the detail ceiling in message fetches. The account owner's own Gmail profile address is suppressed from candidates. Stage 2 looks up a few incoming messages for the most frequent single-recipient Sent contacts, to look for evidence of replies. It requests headers and labels only, then applies deterministic rules (bulk/list headers, group mail, generic automated addresses) to surface up to 10 possible direct contacts; lone inbound messages are not recommended, and one-way sent contacts stay labeled "Possible". Sampling remains biased and incomplete, so a missing contact may reflect sampling limits, another account, or filtering; the page shows count-only diagnostics (sent/received examined, exclusions by category, months covered) to help tell these apart. If bounded sampling is too sparse, a larger Sent-seeded first stage followed by bounded per-contact enrichment is the intended next step. The page distinguishes viable candidates from the displayed top ten. In `npm run dev` only (never in production builds), a positive-control panel lets you privately enter the address of a known correspondent and reports whether it was displayed, viable but below the cutoff, sampled but excluded (with the reason), not sampled, or inconclusive, using the same filtering and ranking code as discovery. The address travels in a POST body, is only compared in memory, and is never displayed, logged or stored. An optional bounded lookup (one list call, at most 10 header fetches) checks whether Gmail has matching metadata; an empty or capped result does not prove absence or relationship quality. Known limitation / follow-up: other past aliases of the owner and multiple addresses of one person are not merged; a safe design would let the user confirm aliases explicitly, per session, rather than infer them from names. Results are not persisted, and feedback remains in page memory only. Message contents are not fetched, stored, logged, or sent to any third party.

The discovery page distinguishes observed message metadata from unverified assumptions. Counts, dates, and addresses do not establish identity, occupation, relationship, or meaningfulness; this prototype does not use email bodies or AI.

### Real-contact evidence pilot

The development-only `/real-pilot` first asks the user to confirm up to five aliases, then samples only messages to/from/cc those aliases. Each sampler run queries at most 30 evenly spaced monthly windows and 30 quarterly windows over the existing ten-year prototype horizon, sequentially, for at most 60 logical list requests and 120 list results; it fetches at most 60 message details, five concurrently, with up to three attempts per request. The initial conversation lookup and the consent-preparation action each run this sampler independently to revalidate the exact selected IDs. A complete review-and-consent flow can therefore use up to 120 logical list requests (360 retry-inclusive list attempts), 240 list results, and 120 metadata detail records (up to 360 retry-inclusive detail attempts); the count-only note in Step 3 describes the initial lookup only. Details request IDs, dates, labels, and selected headers only—never snippets, bodies, raw messages, or attachments. Count-only diagnostics contain request/window/record totals, not addresses or subjects. Window sampling can miss messages; each query returns at most one monthly or three quarterly results, Gmail ordering can favor newer messages within a window, and confirmed aliases/search indexing determine coverage. Recommendations use metadata-only signals to suppress obvious automated, draft, group-only, and calendar-response candidates, but preserve all sampled candidates for manual review. Their role labels are selection hints, not evidence that a conversation is meaningful. The user can change the preselection; only the exact IDs they select are bound into the existing consent token.

## Contextual relationship pilot: Stage 1 (fictional only)

Open `/pilot` to select one of five invented contact scenarios and review at most three bundled fictional threads. The UI previews the count and date range, then requires a separate unchecked-by-default confirmation before displaying the thread text and **prewritten fictional example brief**. This is a Stage 1 wireframe only: relationship labels, evidence references, significance, maintenance, recommendations, and confidence are authored fixture text. The application does not interpret the messages or demonstrate AI relationship understanding. Each example also shows categories, multiple shared-context tags, observed relationship history within the sample, current state, a separate **relationship disposition** (Relationship worth managing / Background only / Unclear), current or unclear open loops (commitment, owner, status, last mention), potential correspondence-derived reasons to engage, a reserved field for developments observed since the last interaction, and unknowns, each citing fictional threads where applicable; insufficient evidence is shown as unknown rather than forced. Clearly past dated plans and vague social suggestions are not treated as current obligations. Only contacts whose effective disposition is **Relationship worth managing** receive the two-state user goal, **This feels right** (record kept in the background, no prompts to increase contact) or **I want to stay better connected** (grounded reasons to reconnect are surfaced). **Background only** contacts remain searchable but receive no relationship-management prompts unless the user overrides the disposition. Current/unclear commitments can still surface independently of nurturing. Corrections to the suggested classification, state, and disposition are shown as the effective interpretation. Corrections and the goal are held in page memory only.

### Architecture and data boundaries

- The pilot route uses local fixtures and deterministic code only. It makes no Gmail/API request, does not call `/discover`, and has no database, browser storage, analytics, server log of messages, AI provider, or outreach action. No fictional content leaves the local development app. It can be reviewed without Google or provider credentials. All fixture text is bundled in client code before the checkbox; the checkbox only controls displaying fiction and is not a security or authorization boundary.
- The fixture fields are date, fictional sender/recipient labels, subject, and body text. The bounded set demonstrates context and uncertainty; it does not represent live message retrieval. The brief keeps classification, significance, maintenance, recommendation, confidence, and unknowns separate, cites local fictional thread IDs, and provides user corrections.
- The existing Gmail POC requests the restricted `gmail.readonly` OAuth scope and stores encrypted credentials in an `httpOnly` cookie for up to 30 days; disconnect deletes the local cookie but does not revoke Google's grant. The pilot neither changes that scope nor reads bodies. For a live pilot, stop before any content request and obtain a separate, explicit user decision. Review Google's then-current restricted-scope verification and security-assessment obligations before enabling real data, especially for any server-side storage or transfer. No production deployment is proposed.
- For a future approved live test, the proposed minimum is only the selected person's user-reviewed, bounded set (no more than three threads), with message date, sender/recipient, subject, and necessary plain-text body text. Exclude attachments and unrelated headers; cap size, redact irrelevant quoted/forwarded text, and show exactly which thread IDs/date range and fields are included before reading. Keep fetched content ephemeral and never put it in logs, fixtures, GitHub, analytics, or persistent storage. Errors should be generic and must not echo tokens or message content. This proposal is not implemented or authorized by this prototype.

### Threat, consent, provider, and retention review

- **Consent gate:** Stage 1 only reviews prewritten fiction. Before any live message metadata/body retrieval, Stage 2 must enforce a server-side, per-contact, pre-retrieval consent gate. A client-side checkbox, hidden UI, or consent value sent by the browser alone is not a security boundary. The server must authenticate the user, validate an explicit and unexpired consent record bound to that user, the selected contact, and the disclosed retrieval scope, and reject the request before making any Gmail request if the check fails. The consent record must be created only after the user reviews the exact thread count/date range/fields, purpose, destinations, retention, and estimated cost; the live retrieval endpoint must independently re-check it. Require separate affirmative consent before any provider transfer. Consent must be revocable by abandoning the flow, and contacts must never be scanned automatically.
- **Minimization and local access:** No real message text or contact identity is used here. If live access is approved, fetch only necessary threads for the chosen contact, omit attachments, minimize quoted text, and present evidence locally for review. The address, message contents, and any corrections must remain transient and out of logs and persistent storage.
- **Provider choice and data flow:** There is no provider integration or provider choice in Stage 1, so no message data leaves the local development environment. A ChatGPT subscription or linked Gmail experience is not an application API credential or authorization to transfer Gmail data. Any later provider requires the user's separate choice, separate API credentials/configuration, explicit transfer consent, and current pricing review; costs can depend on input size and retries. Do not silently enable a provider or assume credentials exist.
- **Tokens and browser session:** The current Gmail POC's encrypted `httpOnly` credential cookie can remain for up to 30 days and contains credentials including a refresh token; cookie deletion on disconnect is not Google-side revocation. The fictional pilot creates no session or persistent data. For a live experiment, ask whether the user wants Gmail connected, set a short pilot-specific retention window, clear transient content at completion/abort, and explain how to disconnect and revoke at Google.
- **Failure handling and policy gate:** Stage 1 has no network/data retrieval failure path. A live implementation must fail closed on consent, auth, size, or provider errors, never log or display raw provider errors containing content or credentials, and offer a retry only after reviewing scope again. Before any real-body test, confirm OAuth verification/security-assessment requirements for the planned access and processing, provider terms, user eligibility/testing configuration, and whether separate Google/provider credentials are needed.
- **User choices required before Stage 2:** Explicit approval for selected-contact body retrieval; an accepted thread/size cap and retention period; whether content may go to an AI provider; which provider (if any), API credentials, and budget; and review of Google/provider policy requirements. No such approval is implied by using `/pilot`.

### Qualitative evaluation

For this Stage 1 UI, review whether the prewritten examples make uncertainty and the consent/data boundary understandable; this does not evaluate model classification accuracy. A later Stage 2 evaluation must feed unfamiliar, wholly fictional exchanges into the real interpretation pipeline (or a separately approved AI provider), compare generated classifications/facts/actions with independently prepared fictional ground truth, and measure false positives, uncertainty, usefulness, and privacy/cost burden. Do not use real message content for evaluation without the separate live-data gates and approvals. Do not judge success by message count or shortlist rank; do not infer objective relationship strength or generate outgoing messages.

### Google Cloud setup (manual)

1. In [Google Cloud Console](https://console.cloud.google.com/) create/select a project and enable the **Gmail API**.
2. Configure the **OAuth consent screen** (External, Testing mode) and add the `gmail.readonly` scope. Add your designated test user(s) under **Test users**.
3. Create **Credentials → OAuth client ID → Web application** with this exact **Authorized redirect URI** (local development):

   ```
   http://localhost:3000/api/gmail/callback
   ```

4. Copy `.env.example` to `.env.local` and fill in `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REDIRECT_URI` (must equal the URI above) and `SESSION_SECRET` (32+ random chars, e.g. `openssl rand -base64 32`). Optionally set `GMAIL_SAMPLE_SIZE` (1–50) or `GMAIL_DISCOVERY_SAMPLE_SIZE` (1–200) to reduce each sample. `.env*` files are git-ignored.
5. `npm run dev`, open <http://localhost:3000/gmail>, and click **Connect Gmail**.

### Credential handling and disconnect

Tokens are kept server-side only in an AES-256-GCM encrypted, `httpOnly` cookie (keyed from `SESSION_SECRET`); they are never rendered to the browser or logged. **Disconnect** deletes that cookie. It does not revoke access at Google: to fully revoke, visit <https://myaccount.google.com/permissions> and remove "Relationship Assistant" (or your OAuth app name).

Cancelled consent, expired/revoked sessions, invalid state, and Gmail API errors show friendly messages without details.

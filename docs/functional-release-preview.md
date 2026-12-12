# Development toolkit and fictional release preview

The [GitHub repository](https://github.com/jjhonson/relationship-assistant) is the authoritative source for shared operator scripts, tests and workflows. Use the files from the full commit approved for the operation. A draft PR makes a candidate available for review. It does not authorize updating a running environment. Run the commands below from the root of the reviewed checkout.

## Choose the runtime

| Intended use | Host and endpoint | Entry point |
| --- | --- | --- |
| Empty fictional development | Developer machine, loopback 3000 | Follow [local setup](../README.md#develop-with-fictional-data). |
| Seeded, disposable release review | Local machine, or an explicitly selected Codespace with a Mac SSH forward, loopback 3002 | Use the release launcher below. |
| Manage a designated development Codespace | Mac with Bash, GitHub CLI and existing SSH access, port 3000 by default | Use the tracked development lifecycle scripts. A stop can stop compute for the selected Codespace. |
| Owner's private personal alpha | Existing private production runtime and owner tunnel, localhost 3001 | Use only the owner's separately approved launch procedure. The repository supplies the guarded npm runtime entry point. [Access boundary](security/personal-alpha-access.md) |

## Release rehearsal

Set `REV` to the full 40-character approved Git commit available in your checkout. From that revision, run:

```sh
bash scripts/preview-release.sh "$REV" relationship-depth
```

The launcher verifies its own Git blob, exports the specified commit into a temporary directory, installs locked app dependencies and seeds fictional JSON. It supplies an isolated home and environment. Wait for the readiness message, open `http://127.0.0.1:3002/`, and stop with Control+C. For a Mac-to-Codespace fictional review use `bash scripts/preview-release-mac.sh "$REV" relationship-depth` only with separate authorization to use that Codespace. The Mac script checks the selected repository, the existing SSH identity and port visibility. It fetches the exact revision into temporary remote storage. The personal checkout stays separate. [Local launcher](../scripts/preview-release.sh) · [Mac preview launcher](../scripts/preview-release-mac.sh) · [Seed](../scripts/seed-release-preview.mjs) · [Loopback supervisor](../scripts/serve-release-preview.mjs)

| Mode | What the fixture exercises | Browser check |
| --- | --- | --- |
| `connected-context` | One authorized upcoming plan, optional calendar preparation, two mailboxes and a workshop memory | [Integrated rehearsal](../scripts/connected-context-acceptance.py) |
| `people-map` | Thirteen people with recorded, possible and unresolved homes | [People map](../scripts/people-map-acceptance.py) · [Expected coverage](geography.md#fictional-acceptance) |
| `full` (default) | People, directory filters, map, commitments, correction and lost acknowledgement | [General preview](../scripts/preview-acceptance.py) |
| `granola-read-only` | Meeting metadata review | [Read-only pilot](../scripts/granola-pilot-acceptance.py) |
| `granola-personal-import` | Fictional selected import | [Import preview](../scripts/granola-preview-acceptance.py) |
| `conversation-memory` | Selected meeting, decline, replay, removal and independent correction | [Selected memory](../scripts/selected-memory-acceptance.py) |
| `relationship-depth` | Cross-channel evidence, sparse records and two same-day receipts | [Relationship depth](../scripts/relationship-depth-acceptance.py) · [Historical receipts](../scripts/historical-evidence-acceptance.py) |

Browser checks need Python Playwright and Chromium. For the integrated rehearsal, use the sequence and expected observations in [relationship depth](product/relationship-depth-outcomes.md). Each fresh release preview can be discarded and recreated.

## Connected-context owner rehearsal

From the reviewed candidate checkout, use its full SHA in the tracked launcher. On Mac with the existing private development Codespace and SSH identity, run `bash scripts/preview-release-mac.sh FULL_SHA connected-context`. Inside the development Codespace, run `bash scripts/preview-release.sh FULL_SHA connected-context` and use your existing private loopback tunnel. Wait for readiness, then open the printed Home URL at `http://127.0.0.1:3002/`. Control+C closes the disposable preview. No personal checkout edits are needed.

1. On Home, enter **Remember something** and type a short upcoming plan in your own words. The fictional example “I'm organizing a neighborhood seed exchange.” has a supported connection. Read your turn and the reply. An ordinary memory, such as “I enjoyed the book about tide pools.”, ends with its receipt.
2. Choose a date within 14 days and **Allow Home to use this plan**, or choose **Keep private**. Follow **View saved moment** to the focused entry. After permission, Home can show Inez’s relevant experience for the seed exchange. Moments lets you withdraw the plan.
3. In Settings, open **Calendar settings → Connect fictional studio calendar**. Review the permission and choose **Connect and refresh**. On Home, use **Prepare for conversation** on Rowan’s date card.
4. Read the brief, open the question mark beside the listening-booth update, then follow **View saved memory**. To compare two meetings with Rowan, choose **two meetings** in Calendar settings’ **Fictional testing controls** and refresh. The second card opens the equipment review. **Partial** coverage withdraws the cards and offers a manual refresh.

The [integrated Playwright rehearsal](../scripts/connected-context-acceptance.py) also checks the Lisbon card and feedback, a private introduction, withdrawal, the workshop import, two fictional mailboxes and the People map. On a fresh preview run `python3 -B scripts/connected-context-acceptance.py` for both widths. [Before and after screenshots](review/connected-experience/README.md)

[Measured judgment and personal-use decisions](product/connection-judgment.md) · [Calendar consent and activation](security/selected-calendar.md) · [Memory evidence and limits](product/selected-conversation-outcomes.md)

## Development Codespace lifecycle

Use `bash scripts/dev-start.sh --name NAME --dry-run` or `bash scripts/dev-stop.sh --name NAME --dry-run` to inspect a planned operation. Dry runs still query GitHub for selection. Actual start and stop require the chosen development Codespace and explicit authorization. Start wakes or reuses compute, starts the development server, and opens a local forward. Stop checks the saved process identities, terminates the owned server group and forward, then stops the selected compute. Neither entry point updates the application revision. [Start](../scripts/dev-start.sh) · [Stop](../scripts/dev-stop.sh)

The scripts share selection, locking and forward ownership in [dev-common.sh](../scripts/dev-common.sh). They stream the checked-out [remote-dev.sh](../scripts/remote-dev.sh) through SSH. The host state directory defaults to `~/.local/state/relationship-assistant`. A mismatched process or stale lock requires inspection. A PID alone is insufficient to identify the server. Stop reports staged or unstaged changes to `next-env.d.ts` and leaves them for review. The lifecycle tests use a fake GitHub CLI and local processes. They supply no evidence about the current state of an owner's Mac or Codespace.

## Local checks and operating tools

| Purpose | Reusable command or source | Scope |
| --- | --- | --- |
| Functional and operator regression | `npm test`, or `npm run test:operators` for the launcher subset | Vitest and Node tests with fictional records. [Lifecycle tests](../src/scripts/dev-workflow.test.ts) · [Mac preview tests](../scripts/preview-release-mac.test.ts) |
| Architecture assessment | `npm run architecture:check`, `npm run --silent architecture:baseline` | One [TypeScript import walk](../scripts/check-architecture.mjs) checks cycles and library-to-App-Router imports. The optional JSON report includes the SHA, tracked edit flag, module sizes and most-imported files. It excludes test support and the generated basemap from application line counts. Computed module names need manual review. |
| Render cost | `npm run architecture:views` | The [measurement script](../scripts/measure-relationship-views.mjs) times synthetic sparse and rich directory and portrait projections. Compare similar machines and workloads. |
| Public geography | `npm run geography:test`, `npm run geography:install` | The [offline tests](../scripts/geonames_install_test.py) use small fixtures. The [installer](../scripts/geonames_install.py) downloads public reference data. The [prebuild hook](../scripts/prepare-geography.mjs) supports skipping that download. [Geography and provenance](geography.md) |
| Distribution | `npm run packaging:check` | The [packaging check](../scripts/check-production-package.py) archives HEAD, installs the lockfile, generates synthetic private files and tests both Next build modes. It verifies traces, checks the physical bundle, starts it on loopback and requests server routes and static assets. The server refuses standalone builds with root `.env` or `.env.production`. Supply optional geography separately in the runtime. |
| Dataset selection | [Dataset profiles](../scripts/dataset-profile.mjs) · [Personal preloader](../scripts/require-personal-profile.mjs) · [Collection validation](../scripts/store-collections.mjs) | Shared by the server, archive and guarded entry points. [Profile tests](../scripts/dataset-profile.check.mjs) |
| Backup and recovery | [Recovery CLI](../scripts/relationship-recovery.mjs) · [Encryption and digest](../scripts/recovery-crypto.mjs) | The CLI implements backup, offline verify, disposable database drill and restore into a separate empty destination. Follow the [recovery runbook](architecture/encrypted-recovery.md) for authorization, passphrases and exact arguments. [Recovery checks](../scripts/recovery.check.mjs) · [Test helpers](../scripts/test) |
| Granola authorization | [Pilot authorization CLI](../scripts/authorize-granola-pilot.mjs) · [Grant validation](../scripts/granola-pilot-grant.mjs) | Operator-only provider controls with separate approval. Fictional browser rehearsals use fixture transports. [Read-only pilot](security/granola-read-only-pilot.md) · [Selected memory](security/selected-conversation-memory.md) |

## GitHub Actions

[CI](../.github/workflows/ci.yml) checks out the exact PR head on Node 24. It runs locked install, lint, architecture checks, tests, offline geography, production build, typecheck and packaging. Its separate public GeoNames download is optional. The [recovery workflow](../.github/workflows/recovery-postgres.yml) runs the [PostgreSQL drill](../scripts/recovery-postgres.check.mjs) against two fresh PostgreSQL 17 services. Review both workflow conclusions on the intended SHA. Interactive previews, personal backup, live provider authorization and owner-runtime updates are operator actions.

## External launcher and updater boundary

The tracked Mac scripts above manage development or disposable previews. The private production runbooks refer to an existing owner launcher. Its installed wrapper and any Mac shortcuts, and the source for any tool that updates the personal Codespace checkout, are absent from the reviewed Git tree. Their names, versions and behavior cannot be verified here. Keep those tools outside the supported shared inventory until their owners supply sanitized, reviewable source. The npm personal entry point starts Next with the selected profile. It does not update the checkout.

This toolkit supplies no in-place personal updater. Any future updater needs a separately approved full revision and expected starting revision, repository and branch. It must refuse an unexpected or diverged head, dirty index or worktree, an in-progress Git operation, an untracked or ignored path collision, or an active writer. It must preserve dataset files, credentials, backups, private configuration and tunnel settings. A temporary source-only build can validate the target without touching those paths. Resetting, cleaning, stashing, overwriting local files or advancing to a moving branch tip is outside that contract.

For a read-only diagnostic with independently obtained installed, approved and candidate full SHAs, run `python3 -B scripts/update-preflight.py CHECKOUT INSTALLED APPROVED CANDIDATE`. It inspects local Git state only, including ignored/untracked collisions, and never returns authorization for an update. A clean result still requires evidence of the installed wrapper and build, operator-controlled exclusion of all writers for the update window, verified private settings/tunnel and an independently recoverable backup. The existing launch tools remain the entry points. The disposable regression is `python3 -B scripts/test/update-preflight.py`. Issue #115 stays open.

To rehearse the private evaluation controls with synthetic records, build a clean exact-SHA Git archive with the locked Node 24 dependencies, then run `python3 -B scripts/local-evaluation-exercise.py /path/to/archive-build /path/to/screenshots` from the matching review checkout. Chromium and Python Playwright are required. It creates an empty temporary working directory, uses a synthetic private profile on free loopback port 3001, intercepts storage reads and refuses outside requests. Run on a separate fictional computer. The private operator config and relationship store are unnecessary. [Desktop result](review/connected-experience/local-evaluation-1280.png) · [Phone result](review/connected-experience/local-evaluation-390.png)

The You workspace distinguishes an objective or a communication preference you declare from observations in a selected conversation. Choose **Declare a preference**, type a first-person statement and save. Open its receipt, revise the wording, and return to the same moment. A four-week view uses the dates of preparations, sent messages and interactions you explicitly recorded.

For the current interface, run the connected-context rehearsal above, followed by `python3 -B scripts/alpha-workspace-acceptance.py` on the same fictional preview. Both scripts accept `--screenshots DIRECTORY` for local fictional review images. Start a fresh `people-map` preview for the radius, map keyboard controls and unknown-city checks.

### Integrated fictional workspace review

Run `bash scripts/preview-release.sh FULL_COMMIT_SHA workspace-review` with Node 24 from the matching checkout. Open the loopback URL printed after the readiness check. The fixture includes an authored introduction, a supported birthday, a cadence suggestion, a group plan and dated fictional activity. Calendar access starts off. Use **Settings → Calendar** to review and explicitly enable the fictional calendar. **Settings → Gmail** opens the eligible person's selected-message review. Corrected wording becomes a separate owner note. The original proposed observation remains in its selected source receipt. Ending the launcher discards this disposable store.

Use the existing `connected-context` and `people-map` modes for the independent browser rehearsals. A real meeting and a mail proposal still use their respective review paths. Individual mail-claim correction does not authorize joint review of both sources.

# Relationship Agent: private backup and recovery

## Recovery objective

If the current Codespace **and** Supabase project disappear, a separately held encrypted snapshot should allow restoring every relationship, capture, personal moment and connection journey, including stable record IDs, source references, correction history, dismissed suggestions and unknown forward-compatible root fields, into a newly provisioned PostgreSQL/Supabase project.

This is **application-data recovery**, not a full Supabase platform backup. It does not include OAuth credentials, storage objects, Supabase Auth users, remote images, application source history or configuration secrets. Those require separate management if they become part of the product.

## Implementation

The portable backup format lives in `scripts/recovery-crypto.mjs`, with an opt-in CLI `scripts/relationship-recovery.mjs` and built-in Node tests `scripts/recovery.check.mjs`.

- Server-only export requires the selected Supabase backend and calls the existing `ra_store_read` RPC with a private `sb_secret_` key and owner UUID. A missing or malformed source fails closed. The app remains on its current storage backend.
- Backup content is encrypted with **AES-256-GCM** and an authenticated manifest, with a fresh nonce and salt for each export. A user-supplied passphrase is derived using **scrypt** (N=32768, r=8, p=1).
- The source project URL, original owner UUID, source revision, version, document and SHA-256 digest are encrypted. The outer JSON contains only format/version, salt, nonce, authentication tag and ciphertext. Individual people, moments and IDs do not appear in the unencrypted envelope.
- Offline `verify` decrypts and verifies the entire snapshot without contacting Supabase. The passphrase is requested in a terminal without echo, not through CLI arguments or Git history.
- A restore requires a **different Supabase project** and a new empty owner UUID; it refuses the same source project, the original owner, or an occupied destination. It writes the complete document in one transaction using `ra_store_write(...,-1,...)` and reads it back to compare its canonical SHA-256 digest and revision.
- The writer syncs a mode-0600 file in a private temporary directory alongside the destination. It reads those bytes back, checks them against the export, authenticates and verifies the digest, then hard-links the complete file to a **new** name and syncs the parent directory. Use a private local filesystem that supports hard links and directory sync. A collision preserves the previous generation. An interruption before publication can leave a private staging directory. A failure after publication calls for independent verification of that file. Failed remote requests never fall back to local JSON or claim success.

## Operating steps (after engineering acceptance)

These examples are for a trusted administrator in an existing, private server environment, **not for a visitor to the Relationship Agent site**. Credentials must remain in protected environment configuration. The reviewed Node 24 runtime supports `--env-file` for reading local variables without printing them.

**Choose the intended source before creating an archive.** For an explicitly approved personal export, the guarded command is `npm run backup:personal -- --output /private/path/new-generation.raenc`. It loads the personal profile and verifies its activation, separate owner and purpose. For an explicitly selected fictional Supabase profile, use `node --env-file=.env.local scripts/relationship-recovery.mjs backup --output /private/path/new-fictional-generation.raenc`. The generic command follows the configuration supplied to that process. JSON storage has no supported encrypted export. Choose a new private path outside the checkout for each generation. Enter and confirm a long unique passphrase in the hidden prompts and keep it separately in a password manager.

**Independence requires off-site possession.** Download the resulting encrypted `.raenc` file using the VS Code Codespaces file Explorer, then store it in at least one user-controlled location **outside both Supabase and the Codespace**, preferably with a second copy. Only then is it an independent backup. Files left in a Codespace or only in the same Supabase project do not count.

### Verify your downloaded copy privately

Do this later, on your own trusted machine or an already approved, independent private computer. Use the copy you downloaded outside the source Codespace and Supabase. Use a private terminal with screen sharing, recording and session logging off. Keep the recovery password in its separate password manager. Keep the archive outside the code checkout.

1. Open the folder containing the reviewed recovery scripts and both database migrations. In its terminal run `git rev-parse HEAD` and `git status --short`. Match the full commit to the revision approved for this drill. The status command should print nothing. If the revision differs or files have changed, stop and ask engineering to identify the reviewed copy.
2. Run `node --version`. This batch was tested with Node 24. If Node 24 is unavailable, stop here. A Mac installation, image download or new service requires separate owner approval.
3. Run `node scripts/relationship-recovery.mjs verify --input "/private/path/downloaded.raenc"`, substituting the actual downloaded file path. Type the password only at the hidden prompt and press Return. A successful verification reports the source revision and record counts. Compare them with what you expected at backup time. An unexpected count, authentication error or missing success message leaves this check unresolved. Keep the original file.
4. For a database drill, first run `docker --host unix:///var/run/docker.sock info --format '{{.ServerVersion}}'` and `docker --host unix:///var/run/docker.sock image inspect postgres:17 --format '{{.Id}}'`. Both must succeed on the trusted local engine and print a version and an image ID respectively. Use an already reviewed local image. If either check fails, record only the offline verification result.
5. Run `node scripts/relationship-recovery.mjs drill --input "/private/path/downloaded.raenc"` and enter the password at the hidden prompt again. The tool creates its own short-lived PostgreSQL 17 database with no network, published ports or database logs, uses memory-backed storage and applies the reviewed migrations. Wait for **Independent recovery PASSED**. This confirms the restored digest, private role checks, occupied-destination refusal and cleanup. An error or interrupted run leaves recovery unconfirmed. If the tool reports a cleanup problem, keep its private diagnostic for engineering.
6. In a private record, note the approved code revision, archive generation, verification date and which checks passed. Keep private paths, counts, identifiers, archive content and the password out of chats and issue trackers. These commands require no Supabase credentials and do not switch the running application.

### Format and compatibility

The v1 limits remain 20 MiB for the entire decrypted manifest and 32 MiB for the outer file. The original digest authenticates the document as written, including missing keys. PostgreSQL v1 exports absent `captures`, `moments` and `connectionJourneys` as empty arrays. Recovery authenticates the original first, then materializes precisely those defaults before writing and compares the full canonical destination digest. An absent `roleAcceptances` key stays absent. Well-formed unknown properties and array order survive. Malformed collections, duplicate record identities, invalid SQL labels and unresolved active evidence fail preflight. Historical corrections can outlive the active memory they retired, and removal can detach a journal basis or withdraw completion evidence. Recovery preserves those decisions.

The same record-shape check runs on application reads and archive verification. A person needs the original source and evidence collections, a capture needs its people and details, and a journal needs its events and basis source IDs. An explicit empty list is valid. Older people may omit later identity, label, and feedback collections. Older captures may omit household details and connections. Recovery preserves these omissions and rejects an absent required collection before contacting the destination.

**Restore after original project loss:** Create a genuinely separate Supabase project, apply the two reviewed schema migrations, then configure `RA_RECOVERY_TARGET_URL` and `RA_RECOVERY_TARGET_SECRET_KEY` privately for that project. Use `node --env-file=.env.local scripts/relationship-recovery.mjs restore --input /path/to/backup.raenc --target-owner NEW_UUID`. The source project credentials need not work or even exist. The tool refuses to write unless the destination is empty and in another Supabase project. Verify the fresh app manually before redirecting any use to it.

**Never paste a live API secret, a real backup file, or a passphrase into a chat, public GitHub issue, PR, or screenshot.** Do not store the encrypted backup in the public repository, either.

## Verification and operating decisions

The [independent recovery workflow](../../.github/workflows/recovery-postgres.yml) applies both production migrations to two disposable PostgreSQL 17 servers. It encrypts a fictional export, restores into the empty destination, reads it back and checks its digest. The suite exercises rejection of a wrong passphrase, altered content and an occupied destination. This verifies the recovery code for the tested revision. The owner verifies possession and freshness of each offsite generation and chooses the backup interval. Run a private actual-file drill only on explicit authorization.

### Dated observations in v1

New generic pasted receipts can include up to 20 derived topics and 20 derived facts. Each text field is at most 500 characters. The source ID owns these observations. Current memory continues to use the existing aggregate records. A legacy receipt with ambiguous contributors on the same day retains its link and any independent evidence.

The v1 archive contains the full document. Earlier readers preserve unknown source fields on ordinary read/write and encrypted round-trip, but their receipt views can still misattribute historical values. For a rollback, keep the compatible evidence reader when disabling new capture. Retain the complete encrypted document and avoid projecting sources onto an older schema. There is no backfill.

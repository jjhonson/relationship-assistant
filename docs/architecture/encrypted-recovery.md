# Relationship Agent: private backup and recovery

**Stage:** Independent fictional application-data recovery passed November 26 (PR #77). Not a full platform restoration or an approved real-person pilot. See [Issue #54](https://github.com/jjhonson/relationship-assistant/issues/54).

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

These examples are for a trusted administrator in an existing, private server environment, **not for a visitor to the Relationship Agent site**. Credentials must remain in protected environment configuration. Node 22+ supports `--env-file` for reading local variables without printing them.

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

## Evidence so far

- **Nov 26 independent real-PostgreSQL drill PASSED:** [GitHub Actions run 45870155564](https://github.com/jjhonson/relationship-assistant/actions/runs/45870155564) provisioned two independent clean PostgreSQL 17 server containers, applied the two production schema migrations to each, wrote a synthetic source dataset, encrypted it with the actual AES-256-GCM/scrypt backup module, decrypted it, restored into the second database using the real SQL gateway, and re-read it with matching canonical SHA-256 digest. Stable source IDs, correction history, capture, moment, connection journey, and unknown forward-compatible fields survived. Wrong-passphrase, altered ciphertext, occupied destination, orphaned relationship and unauthorized browser roles were rejected. **This test uses invented fixtures only**, not the live Codespace Supabase dataset or an offsite snapshot; it does not by itself complete the personal-alpha recovery gate.

- The live private development database contains only fictional test records. The latest observed checkpoint was revision 9 (one relationship, three authored captures, one private moment).
- SQL exercise on November 25 imported the complete current fictional document into another empty owner namespace in the same Supabase project, proved **JSONB equality** and record counts, and rolled the transaction back. This confirms transactional logical restoration but **does not** satisfy separate-project recovery.
- Automated recovery checks cover encryption/decryption, authenticated tamper and wrong-passphrase rejection, exact provenance/correction/unknown-field preservation, destination collision refusal, separate-project simulated RPC restoration and re-read, and file permission/no-overwrite behavior.
- On Nov 26 the owner confirmed that the CLI created an encrypted backup of the actual fictional dataset, saved the passphrase separately in a password manager and downloaded the backup to their Mac. **Actual offsite copy restoration passed November 26** (PR #77): authenticated encrypted file, restored into fresh network-isolated PostgreSQL, canonical SHA-256 match, private-role and occupied-destination checks, disposable container removed. No separate managed project was created and no real data was imported.

## Remaining acceptance gate

1. Independent fictional PostgreSQL restoration CI green (completed Nov 26); rerun after changing recovery code.
2. Real encrypted export of the current fictional Supabase dataset and offsite download: completed by owner report on Nov 26; actual downloaded file verified by the independent drill.
3. Completed Nov 26: restored the actual offsite file into a separate fresh PostgreSQL database and verified exact canonical content.
4. Wrong-passphrase and corrupt-file refusal covered by automated tests; occupied-destination refusal verified in the private actual-file drill.
5. Decide backup frequency and secure off-site storage for the real-data pilot. Test restore after a simulated loss of access to the source project.
6. Review restricted server identity/authentication before any real-contact use, and obtain explicit owner authorization for merges and private real-data migration.

**Cost:** A second managed Supabase project or paid branch may incur charges or free-plan limitations. Do not provision anything billable without owner approval. An independently hosted local PostgreSQL environment is another valid test destination if it faithfully supports the same migration and recovery workflow.

### Dated observations in v1

New generic pasted receipts can include up to 20 derived topics and 20 derived facts. Each text field is at most 500 characters. The source ID owns these observations. Current memory continues to use the existing aggregate records. A legacy receipt with ambiguous contributors on the same day retains its link and any independent evidence.

The v1 archive contains the full document. Earlier readers preserve unknown source fields on ordinary read/write and encrypted round-trip, but their receipt views can still misattribute historical values. For a rollback, keep the compatible evidence reader when disabling new capture. Retain the complete encrypted document and avoid projecting sources onto an older schema. There is no backfill.

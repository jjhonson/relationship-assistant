# One private Granola read

The separate [selected conversation review](personal-granola-import.md#private-personal-review-activation) supports a bounded grant-free picker after explicit activation. These instructions cover the original one-meeting pilot.

The owner accepted the fictional import and approved preparation of this capability on December 6, 2026. Deployment, credential creation and an actual selected read each still need owner approval. Personal interpretation and save are unavailable in this candidate. Existing OpenAI settings and the old Granola enablement flag cannot enable them.

## One owner check with fictional data

Use the exact-head Mac command in draft PR #111 with the final argument `granola-read-only`. Once the launcher is ready, open `http://127.0.0.1:3002/` in a private window. Choose **Preview a Granola conversation** → **List meeting headers** → **Earlier workshop meeting**. Confirm permission for the invented conversation and optionally request the short original excerpt. Choose **Read selected meeting**. The preview should identify Rowan Vale, four turns and a possible existing encounter. Close it and refresh. The profile should contain the same memory. The standard fictional launcher without that argument still provides full import and removal.

## Decision before any real read

1. Obtain separate approval for the exact release and its installation in the private personal runtime. Verify that the owner-only Codespace and SSH tunnel are private, signed-out access is denied, and no personal files or credentials enter builds, archives or logs. Build the reviewed revision in the existing fictional build environment before introducing any key.
2. Confirm which version of the Platform Terms, User Terms, order form and workspace retention/export policy governs this Business workspace. The public API guide describes custom agents and CRM sync, Personal API keys on Business/Enterprise, no sandbox, 25 requests in a burst and five requests per second sustained. The owner confirmed Business and key availability. Verify actual entitlement, quota, fees and processing authority. Stop if payment, expanded access, or policy exceptions are requested. [Granola API guide](https://docs.granola.ai/help-center/sharing/integrations/granola-api)
3. The published December 19, 2025 Platform Terms describe internal business use in §3.1, customer responsibility for lawful use and third-party integrations and competitive-use restrictions in §§3.2, 3.4 and 3.5, and responsive removal or discontinuation in §3.6. Review §§6, 8 and 10 and the governing order form as well. The User Terms assign responsibility for permissions and customer control. Applicability to this account, later downstream retention and commercial rights remain unresolved. [Policy index](https://www.granola.ai/policies) · [Current Platform Terms link](https://docs.granola.ai/help-center/policies/terms-of-service/platform-terms-of-service) · [Dated Platform Terms PDF](https://www.granola.ai/static/Granola-Platform-Terms-2025-12-19.pdf) · [User Terms](https://docs.granola.ai/help-center/policies/terms-of-service/user-terms-of-service)
4. Choose one small, ordinary internal professional conversation, owned by the configured account, with an existing confirmed relationship. Verify participant permissions and applicable confidentiality rules for that specific meeting. Exclude family material, confidential client matters, other workspaces and competitive note-taking development. If permission for this purpose is unclear, defer the read. A specific clarification the coordinator can take to the provider is “Which terms govern our Business workspace, and do they permit an owner-authorized internal agent to read one owned meeting transiently? What discontinuation, deletion and post-revocation obligations apply?” Clarify commercial rights separately before a commercial launch.

## Later private setup

Only after approval, the owner creates a dedicated **Relationship Agent** Personal API key for **Personal notes** with **Public notes** and deletion off. Personal notes may include shared notes. The app separately verifies actual owner identity. The one-meeting limit comes from the application.

In the existing private runtime, keep the guarded personal Supabase profile as configured. Use its existing ignored `.data/personal.env`, a regular owner-only file (0600) in an owner-only `.data` directory (0700). Add the following non-secret settings there, using the confirmed owner email, a stable account/workspace identifier of 8–80 letters, numbers, underscores or hyphens, and the owner's time zone. Do not place them in shell startup files, a repository secret, a client variable or the fictional environment.

```dotenv
RA_PERSONAL_GRANOLA_PILOT=read-only
RA_PERSONAL_GRANOLA_OWNER=<confirmed-owner-email>
RA_PERSONAL_GRANOLA_CONNECTION_ID=<stable-private-account-binding>
RELATIONSHIP_USER_TIME_ZONE=<IANA-time-zone>
NEXT_TELEMETRY_DISABLED=1
```

The secret setting is `RA_PERSONAL_GRANOLA_KEY=<dedicated-personal-key>`. To add it once without typing it into a command or printing it, run this block in Bash in the owner's private Codespace terminal, then paste only at the hidden prompt. It requires the existing protected file and rejects a duplicate key setting. Clear the clipboard afterward. Keep terminal recording, shell tracing, Node HTTP debug logging, telemetry and external tracing off.

```bash
(
  set +x
  umask 077
  file=.data/personal.env
  [[ -f "$file" && ! -L "$file" && -O "$file" && $(stat -c %a "$file") == 600 &&
     -d .data && ! -L .data && -O .data && $(stat -c %a .data) == 700 ]] || exit 1
  if grep -Eq '^[[:space:]]*(export[[:space:]]+)?RA_PERSONAL_GRANOLA_KEY[[:space:]]*=' "$file"; then exit 1; fi
  IFS= read -rs -p 'Dedicated Granola key (hidden): ' pilot_key </dev/tty || exit 1
  printf '\n' >/dev/tty
  [[ -n "$pilot_key" && "$pilot_key" != *"'"* && "$pilot_key" != *[[:space:]]* ]] || exit 1
  builtin printf "\nRA_PERSONAL_GRANOLA_KEY='%s'\n" "$pilot_key" >> "$file"
)
```

Use the existing owner-controlled tunnel with Mac origin `http://localhost:3001` and the server bound to loopback. For an approved, already-built installation the server command in the Codespace is `npm run personal -- --hostname 127.0.0.1 --port 3001`. Verify port 3001 is private or unforwarded in the Codespace Ports panel. In Mac Terminal, use the existing SSH identity and existing Codespace name. With `RA_CODESPACE` and `RA_CODESPACE_SSH_KEY` set to those existing values, run the following in a separate terminal and keep it open.

```bash
test -f "$RA_CODESPACE_SSH_KEY" && test -f "$RA_CODESPACE_SSH_KEY.pub" &&
  gh codespace ssh -c "$RA_CODESPACE" -- -i "$RA_CODESPACE_SSH_KEY" -o ForwardAgent=no -o ExitOnForwardFailure=yes -N -L 127.0.0.1:3001:127.0.0.1:3001
```

Open `http://localhost:3001` in a private browser window. Do not replace a running personal app without the separate runtime-update approval. The browser must return a Secure, HttpOnly, SameSite=Strict cookie on this exact origin before the first provider request. macOS Safari and the actual SSH tunnel still require owner verification. If the cookie check fails, stop and leave its protections in place.

## Authorize and inspect exactly one meeting

1. Once the owner approves this particular one-meeting attempt, run `npm run granola:authorize -- --one-meeting` from the protected checkout. This creates a ten-minute, one-use operator approval under `.data`. It contains only an expiry and a hash bound to the dataset, owner, connection, key and zone. The first authorized list reserves it by atomic rename, then removes it. It cannot be reused after a crash, refresh, failed read or another process winning the reservation. A new attempt requires deliberate operator authorization. If an unused approval expired, remove just `.data/granola-pilot.allow` before issuing a new one. A crash can leave an inert hidden claimed file with the same limited contents. Application backups include neither file.
2. From private Home choose **Preview a Granola conversation**. Listing discloses and reads up to five headers. Use the optional creation-date cutoff before listing. At most one additional page can be requested explicitly. General navigation, cookie setup and choosing a radio button issue zero provider requests. Creating a key alone cannot start a read.
3. Select the authorized owned meeting. Confirm permission and, if speaker validation warrants it, opt in to reveal at most 160 characters from one other-channel turn. **Read selected meeting** consumes the one-meeting allowance immediately before fetching its metadata. The app verifies ID, owner, version, attendees, and one existing confirmed match, then reads up to eight pages of 50 turns with an 80,000-character limit. Each response is capped at 512,000 bytes and eight seconds. Reads are spaced below five per second. The final metadata check is for this selected note only. Auth failure, throttling, excessive size, malformed pages, ownership changes or unsafe attribution end the attempt. Choose a smaller meeting under fresh approval if necessary. [Header contract](https://docs.granola.ai/api-reference/list-notes) · [Selected note](https://docs.granola.ai/api-reference/get-note) · [Transcript](https://docs.granola.ai/api-reference/get-transcript)
4. Inspect the matched person, creation versus encounter dates, time zone, speaker roles and uncertainty, turn count, timestamp/link availability and possible duplicate status. A successful preview reports completion of available pages. An invite alone cannot establish attendance. Verify actual field shapes, access, version behavior and costs privately. Report only pass/fail and a sanitized category of discrepancy to the coordinator. Keep titles, identifiers, screenshots, names and quotations in the private runtime.

The pilot has no interpretation, save, re-import, historical-passage or local-removal action. It uses the existing store for local identity and duplicate checks. Provider content stays outside the store, archives and model APIs. Short-lived server memory holds opaque handles and the active read. The full transcript is released after the response. The private browser receives header metadata and a minimal preview, including an excerpt only when requested. It uses no browser storage and returns no-store responses. Closing, leaving the page or refreshing clears the preview. Switching tabs preserves it within its deadline. Closing an active read sends a separate cookie- and challenge-bound cancellation over the same private loopback connection. The displayed result expires within one minute. The browsing session expires within five minutes. Previously delivered text can still exist in browser/OS memory, developer tools, copies or screenshots. The generic application route may remain in history.

**Disconnect** by closing the pilot, withdrawing any unused approval and disabling `RA_PERSONAL_GRANOLA_PILOT` in the protected environment, then restarting the private runtime. Restart discards in-flight sessions. **Revoke** the key at Granola to withdraw provider permission, then remove the private key setting using the owner's protected editor. **Local removal** is a separate action outside pilot mode for previously retained sources. There is nothing to remove after a read-only preview. Earlier user-held encrypted archives retain their snapshots. [Local removal and restore](personal-granola-import.md#what-local-removal-changes)

## Separate future decision for interpretation

Before any personal save, establish meeting-specific authority for transfer to the named OpenAI model, its API data handling and incremental cost, and retention, revocation and deletion obligations. A later reviewed release needs separate transfer and commit controls. Immediately before interpretation, fetch the same bounded selection afresh, compare its actual content and speaker/metadata digest with the reviewed selection, and require renewed review on any change. Recheck authorization, owner, scope, source version, selection and local revision immediately before commit. A provider without immutable snapshots can still change or revoke data after the last check. Resolve or explicitly assess that residual race before enabling personal saves. No environment setting enables this in the current candidate.

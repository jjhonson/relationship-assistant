# Importing one Granola conversation

The Home link and the request “Import a Granola conversation” open the same picker. The pinned private release preview runs the entire workflow with a synthetic transport and fictional JSON. Personal activation is locked in code. The owner confirmed Business access and availability of Personal API keys on December 6, 2026. Actual key scope, endpoint payloads, pricing/quotas, permitted model processing and post-revocation retention await separate approval and verification.

## One meeting

Listing makes one GET for five note headers. Next page and the optional creation-date cutoff allow historical selection. Only a non-deleted note owned by the configured email is eligible. A creation date says when the note was made. The encounter date comes from the transcript in the user’s configured zone. Conflicting scheduled dates, multiple local days and missing timing require confirmation.

Choosing a listed meeting authorizes reading that note and paging its transcript. The reader checks note identity, owner and version on selection, save and evidence retrieval. There is no body read on navigation. Summary, private notes, attachment bodies and linkage to other notes are unused. The owner and correspondent must be distinct speakers. The correspondent needs a unique saved confirmed email or current explicit email assertion. Named roles on distinct microphone/speaker channels can resolve directly. Two stable unnamed diarization labels on these separate channels require affirmative recognition. One-channel recordings, inconsistent speakers, unknown people and groups are withheld. The owner can go back or cancel.

The complete-meeting limit is eight pages of up to 50 turns and 80,000 interpreted characters. Each request has an eight-second deadline and a 512,000-byte response limit. Oversized meetings offer one five-minute UTC passage. The interval uses complete timed turns inside both bounds. An untimed recording cannot supply a bounded passage. The receipt identifies partial coverage. The fixed-host GET transport rejects redirects and avoids Next's fetch cache and URL tracing. Rate limits require a later user retry.

**Agree and save conversation** authorizes the selected content for the existing extract-only interpreter. Fictional preview uses the local attributed-turn interpreter regardless of model configuration. Future approved personal use would send the selected speaker-labelled turns, encounter day and target label to the configured OpenAI model with storage disabled. No address book, full existing profile or raw Granola metadata is sent. Only the derived memory and checked receipt enter the atomic store. The takeaways come from the saved record. Sparse evidence can yield fewer than three.

## Provenance and recovery

The v1 source has type `transcript` and a random local source ID. The receipt binds a non-secret account/dataset scope digest to the canonical API note ID, target, provider version, reviewed transcript/actor/date digest, full or partial range, import instant, validated optional meeting link and up to eight claim locators. The API note ID and the document ID in the web link can differ. A claim locator stores the hash of a retained fact, exact reported UTC bounds and a hash of the attributed provider turn. The app retains no transcript, source title, verbatim passage or API credential in the document.

Current record validation and archive preflight enforce scoped uniqueness and bounded shapes. The shared store checks the match, consent and duplicate again inside its mutation, including CAS retries. An exact replay returns the existing receipt. A changed target/version/range or possible prior manual encounter with the same person/day stops before interpretation. The comparison offers skip. Attaching a new source to a prior encounter is deferred. Independent confirmed values and corrections keep their authority. Imports use the encounter day for contact history.

A portrait or preparation source opens the retained interpretation. For a supported fact the app derives the locator from the actual attributable turn, checks current ownership, source version, timestamp, actor, retained claim and content digest, then displays a short transient passage. Coarse, overlapping or absent timing yields meeting-level provenance. A changed, revoked or deleted original yields an unavailable message. The meeting link opens only on the user’s action. It conveys no promise about future access.

Recovery uses the existing encrypted archive, different empty PostgreSQL target, validation and canonical readback. Restoring requires no Granola key. Restored records carry no open review or verified-availability state. A different dataset/account binding cannot read old locators. Rebinding restored locators to a new authorized dataset would require a separately reviewed operation.

## Personal activation gate

The private personal-profile configuration proposed for a later pilot is `RA_PERSONAL_GRANOLA_ENABLED`, `RA_PERSONAL_GRANOLA_OWNER`, `RA_PERSONAL_GRANOLA_CONNECTION_ID` (stable, non-secret account/workspace binding) and `RA_PERSONAL_GRANOLA_KEY`. Separate model approval uses `RA_PERSONAL_GRANOLA_MODEL_APPROVED` and a named `OPENAI_RELATIONSHIP_MODEL`. Only the protected ignored personal environment may hold the key. These settings cannot enable this release. Standard preview and tests use zero real credentials.

1. Review Granola terms, third-party processing authority and retention after access loss. Implement and test local source removal across shared facts, independent user corrections, historical observations, contact dates, journal references and derived suggestions. The current release blocks real activation because that removal is incomplete. Clearing a link or disconnecting cannot erase previously retained interpretations. Older independent backups preserve their snapshots.
2. After separate approval, the owner creates a dedicated **Relationship Agent** Personal API key for Personal notes only, with no Public notes or delete permission. Configure the confirmed owner and a stable connection ID privately. Never use workspace/admin keys. For disconnection, close the current review, disable the configuration and restart the protected runtime. Revoke the key at Granola for provider-side revocation. Rotating a key invalidates pending reviews. Changing account bindings isolates prior receipts.
3. Authorize a single owned read separately from the later model-transfer/save decision. Confirm actual fields, speaker-channel semantics, version behavior, cost and deletion/revocation behavior before broadening use.

## Fictional acceptance

Use the existing pinned private preview launcher with the full #111 head. In a private fictional checkout the entry point is `bash scripts/preview-release.sh FULL_SHA`. Start from a fresh fixture for the complete checklist. Browser automation can repeat the sequence with `python3 scripts/granola-preview-acceptance.py` against its loopback port, or `--port PORT` for another isolated loopback fixture.

- From Home open the link, list meetings, page to the historical visit, then return to the first page. Review the creation dates.
- Select **Earlier workshop meeting**. Compare the dated manual encounter and skip. Select **Workshop catch-up**, inspect Rowan and the actual encounter date, and save the complete meeting.
- Inspect the owner plan and Rowan’s interest. Open the saved source and **View supporting passage**. Close it. In **Prepare for a conversation**, choose Rowan and follow the Granola evidence link.
- Reopen the same meeting using the natural request. Verify the saved receipt. Repeat by keyboard and at 390px. Check private drafts, pasted capture and ordinary navigation with the existing release preview regression.

[Granola personal-key policy](https://docs.granola.ai/help-center/sharing/integrations/granola-api) · [List notes](https://docs.granola.ai/api-reference/list-notes) · [Get note](https://docs.granola.ai/api-reference/get-note) · [Get transcript](https://docs.granola.ai/api-reference/get-transcript)

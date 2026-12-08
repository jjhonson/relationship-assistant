# One selected conversation to relationship memory

The owner can review an existing one-to-one relationship, see an earlier receipt or possible same-day overlap, then authorize interpretation and saving together. The offer names the meeting, person, day, range, turn count and model. **Choose another meeting** or **Close review and disconnect** leaves the review. After saving, the receipt links to the retained interpretation. The person's portrait and preparation use dated evidence. **Moments → Your world** holds the owner's observations and allows a correction. The original source can be withdrawn through **Review local removal**.

## What was exercised

The protected personal-mode path was exercised in an isolated temporary directory using invented settings, mock Granola GETs, mock Responses output and a revisioned in-memory implementation of the existing storage RPCs. Tests also exercise the fixed HTTPS request construction with a fake socket. The private browser rehearsal uses fictional JSON. Model interpretation, deployment to the personal runtime, billing, account retention and real transcript retrieval remain unverified. The earlier personal pilot returned headers and selected metadata.

The pasted-conversation interpreter accepts a person's name, existing memory and proposed updates by existing ID. Its response has no place for turn-indexed owner observations. The selected-turn contract shares its Responses envelope and maps up to eight validated observations directly into the existing interaction extraction and owner observation types. It never supplies a person name from the profile, prior facts or commitment tokens to the interpreter. Commitment matching runs locally against the reviewed dialogue. The same projection, correction, receipt, removal and recovery code serves both storage adapters. There is no storage migration.

## Transfer and charge envelope

| Decision | Candidate behavior |
| --- | --- |
| Destination | One native HTTPS POST to `https://api.openai.com/v1/responses` with the separately configured model credential. No redirects, tools, model fallback or automatic retry. |
| Model and payload | Exactly `gpt-4.1-mini-2025-04-14`. Fields are `model`, `store: false`, `max_output_tokens: 1024`, fixed extraction instructions, `input`, and a strict JSON schema in `text.format`. Input contains the encounter day and ordered objects with `actor` (`me` or `them`) and normalized turn text. No header, profile, account, prior conversation or turn metadata is added. A person's name or personal detail spoken in dialogue can travel with that turn. |
| Request budget | One model request per deliberately approved import. The complete serialized request must fit in 7,168 UTF-8 bytes. The input allowance is 8,192 tokens, budgeting at most one text token per byte and reserving 1,024 for service framing. Output is capped at 1,024 tokens including structured output. The response must report usage within both bounds. The API has no per-request input billing cap in this payload. Confirm token accounting and rates for the account before approval. |
| Cost decision | At confirmed per-million rates, the budgeted ceiling is `0.008192 × input rate + 0.001024 × output rate`, plus any applicable account charges. Confirm the named snapshot is available, structured-output support, pricing, quota and any Granola entitlement or fees. An interrupted request may be billable. |
| Limits and failures | One concurrent interpretation per private runtime, with an exclusive lock across workers sharing its protected directory. A model response has 20 seconds and 32,768 bytes. Recognized addresses, URLs and credential/identifier patterns or an oversized request can be narrowed to a timed passage. The screen cannot identify every secret in prose. A sparse conversation can retain just an encounter receipt. |
| Storage and retention | The app persists derived observations and the existing minimal source receipt, including bounded hashed locators where supported. The model input, raw output and dialogue are transient. `store: false` requests no stored Responses object. The owner must verify account-specific abuse monitoring, retention, regional processing, deletion obligations and fees with the providers. Existing encrypted backups retain their own snapshots. |

Offer creation and replay make zero model requests. The server re-reads the selected turns and owned metadata and compares the entire reviewed content, attribution, date evidence, range and version. It checks the current target and duplicates, verifies the cookie-bound offer and protected model scope, and issues the request. The write independently checks a server-only grant, receipt binding, target revision and duplicates. It re-reads the content and provider metadata on each new write attempt, including a database revision conflict. A lost database acknowledgement gets a readback. Model failure or an unconfirmed write consumes that offer. Reopen the source to check the receipt before explicitly authorizing another interpretation.

Granola, OpenAI and the local store do not share a transaction. The provider can edit or revoke the original after the last check. Cancellation also cannot recall bytes already sent or a database transaction already submitted. The retained observation records what the reviewed source supported at the time. Personal historical passage reads stay disabled. A validated original meeting link can be opened deliberately while the approved account binding is active.

## Later activation by the coordinator and owner

1. Review the exact candidate and fictional outcomes. Obtain separate owner approval for merge and runtime update. Keep the existing read-only configuration through an owner-authorized check that the actual selected transcript, speakers and timestamps can be read in the private tunnel. Relay only sanitized results.
2. Confirm the owner's authority to interpret and retain this selected conversation, the Granola workspace terms and the transfer, retention and cost decisions above. If the snapshot is unavailable, the input accounting is unsuitable or terms remain unresolved, keep selected review in place. Changing the model requires a new reviewed configuration and tests.
3. Only after explicit activation approval, use the existing single private production Codespace, personal dataset and private loopback tunnel. In its owner-only `.data/personal.env` (regular file 0600 inside directory 0700), preserve the existing bound provider owner, aliases, connection ID, key, time zone, personal project URL and dataset owner ID. Ensure the protected project URL and owner ID match the active dataset settings. Remove the pilot activation. Set these additional selections in that protected file using the owner's private editor.

   | Setting | Approved value |
   | --- | --- |
   | `RA_PERSONAL_GRANOLA_IMPORT` | `selected-memory` |
   | `RA_PERSONAL_GRANOLA_MODEL` | `gpt-4.1-mini-2025-04-14` |
   | `RA_PERSONAL_GRANOLA_MODEL_KEY` | A credential approved for this model/project. The ordinary capture key is never a fallback. |
   | `RA_PERSONAL_GRANOLA_BUDGET` | `1-request/8192-input/1024-output` |
   | `RA_PERSONAL_GRANOLA_WRITE` | `selected-derived-memory` |

4. Use the existing approved private launcher with telemetry disabled and tracing off. Open `http://localhost:3001` through the owner-only tunnel. Select one authorized owned meeting, resolve any date/speaker/person uncertainty, check overlap and use **Interpret and save this conversation**. Review the receipt, preparation and Moments. The approval is specific to this selection. Routine imports need no Terminal grant.
5. To withdraw interpretation, close the review, revert the protected import mode to `selected-review`, remove the selected model/write settings and restart the approved runtime. Existing keys alone grant no model or write capability. If a crashed worker left `.data/selected-memory.lock`, check the saved receipt and provider usage, verify the worker has stopped, then clear only that empty lock before a deliberate retry. Do not automatically repeat the model request.

[Private selected review, scope and recovery](personal-granola-import.md) · [Original read-only pilot and tunnel](granola-read-only-pilot.md) · [Fictional acceptance matrix](../product/selected-conversation-outcomes.md)

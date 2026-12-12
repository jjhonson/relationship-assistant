# Relationship Agent

Relationship Agent is a private, single-owner alpha for remembering the details that make a conversation personal. Open someone’s record before a call to recall what you discussed, which plans were still tentative, and what you promised to do. Each saved observation has a date and a source you can inspect. A person you rarely see can have a short, useful record without generating a reminder to contact them.

## What you can do

Use Home to enter an encounter, ask about a person, or prepare for a conversation. If a name matches several people or the speakers in a pasted exchange are unclear, the app asks for clarification. People brings together contact details, shared history, commitments and recent developments. You can inspect conflicting observations, correct a memory, or record the outcome of a conversation. You gives your own experiences and ideas a place separate from another person’s profile.

Choose **Remember my note** for your own typed words. The app saves a dated receipt locally in fictional mode or to the configured private store in personal mode. Open the receipt to choose a person or give someone new a recognizable label. A first-name match stays unassigned until you choose.

A conversation can come from a manual paste, a copied message exchange, or an explicitly selected import. The person-first Gmail flow reviews candidate messages before requesting their bodies. Settings opens the Granola review and available fictional calendar controls. The Granola flow binds approval to a particular meeting and person. Reopening a receipt shows the observations that source supports, even if a later conversation changed the current picture. When an older receipt lacks enough information, it says so. Imported conversations retain derived observations and provenance. Deliberately authored notes retain their original wording. [Conversation examples](docs/product/relationship-depth-outcomes.md)

## How it works

The application uses TypeScript, React, the Next.js App Router and Tailwind CSS. Pages and shared components present the views. Server actions validate the selected person, date and permissions. Provider-specific modules acquire the selected material. The relationship domain reconciles observations with existing facts, commitments and owner corrections. The same records supply the directory, conversation preparation and source receipts. [Storage architecture](docs/architecture/personal-alpha-storage.md)

Fictional development uses a local JSON store. The guarded personal runtime uses a server-side Supabase PostgreSQL adapter with a fixed owner and revision-checked writes. An encrypted snapshot can be verified offline and restored into an independent empty destination. The current access boundary is the owner’s private runtime and tunnel. Inviting other people requires separate identity, data isolation and revocation work. Provider access and personal data use each require explicit approval. [Access and isolation](docs/security/personal-alpha-access.md) · [Recovery](docs/architecture/encrypted-recovery.md)

A disabled personal pilot can compare an authored Moment with one or two specifically approved dated observations in the private runtime. The owner reviews each source before one local comparison. [First private evaluation and approval checklist](docs/security/personal-alpha-access.md#one-private-local-evaluation)

## Develop with fictional data

Use Git, Node.js 24 and npm in a clean checkout of the revision you intend to test. The following commands install the locked dependencies and start an empty fictional app on loopback. Leave provider credentials unset. Open `http://127.0.0.1:3000` and use invented people and notes. Stop the server with Control+C.

```sh
npm ci
RA_DATASET_MODE=fictional RA_STORAGE_BACKEND=json npm run dev -- --hostname 127.0.0.1
```

For the connected-context walkthrough, use `bash scripts/preview-release-mac.sh FULL_SHA connected-context` on Mac with the existing private development Codespace, or `bash scripts/preview-release.sh FULL_SHA connected-context` inside it. Save a plan in your own words, open its Moment, then connect the fictional studio calendar once and inspect the evidence for Rowan’s meeting. [Four-step owner rehearsal](docs/functional-release-preview.md#connected-context-owner-rehearsal)

The release preview starts its own fictional dataset at port 3002 from an exact Git commit. Its browser rehearsals cover a long meeting, a sparse relationship, repeated submissions, corrections and historical receipts at desktop and phone widths. The tests use synthetic data and controlled transports. Their results establish application behavior. The owner assesses usefulness and interpretation quality separately. [Preview and operator tools](docs/functional-release-preview.md)

## Verify a change

Run `npm run lint`, `npm test`, `npm run geography:test` and `npm run architecture:check`. Build in a clean source-only checkout with `RA_SKIP_GEOGRAPHY_INSTALL=yes npm run build`, then run `npm run typecheck`. Python 3 is required for the offline geography and packaging checks. Run `npm run packaging:check` to verify production traces and a runnable distribution from the current commit. GitHub Actions also exercises encrypted recovery across two disposable PostgreSQL servers. [CI](.github/workflows/ci.yml) · [Independent restore drill](.github/workflows/recovery-postgres.yml)

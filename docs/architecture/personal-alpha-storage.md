# Personal-alpha storage

The application reads and writes a versioned relationship document through [the relationship store](../../src/lib/relationship-store.ts). It holds people, captures, Moments and connection journeys, together with optional fields such as role updates. A server render can share one validated snapshot across its layout and page. Actions read the current backend again before changing a record.

In the connected-context fictional rehearsal, two optional Moment fields carry the selected calendar instance or dated Home authorization. Calendar is a plan, separate from the contact timeline. The Home response is bound to the plan, person and supported claim. Older v1 Moments need neither field. The active JSON writer uses the existing locked document transaction, and the recovery fixture exercises both additions through encrypted restore and the PostgreSQL round trip. Personal use of these new paths remains gated. [Calendar retention and activation decisions](../security/selected-calendar.md)

## Backends and ownership

Fictional development defaults to JSON under `.data/`. A writer acquires an exclusive lock, reads current state, writes and syncs a temporary file, renames it into place, and syncs the directory. A conflicting writer receives a retry message. The private production profile requires explicit activation, a separate owner identifier, a marked document and the server-side Supabase backend. Operator credentials stay outside the repository. The browser receives the data needed for the current interaction. [Profile and access requirements](../security/personal-alpha-access.md)

PostgreSQL stores the four collections in a non-exposed `ra_private` schema. The dataset row carries revision and root properties. Rows retain stable IDs, JSONB payloads and collection order. Connection journeys reference their relationship. The application keeps one domain representation for both backends so that correction history, source IDs and supported unknown fields survive round trips. The database rejects malformed records and orphaned journeys in the transaction. [Migrations](../../supabase/migrations) · [Server adapter and failure handling](supabase-app-adapter.md)

## Recovery and retries

An identified manual paste shares its pending interpretation and save only within one worker and authorized scope. A retry checks the durable receipt first. A crash after disclosure to the model and before a committed receipt can result in another model request on explicit retry. The database adapter confirms an uncertain write by reading the expected revision and document. If confirmation fails, inspect the record before authorizing another attempt.

The portable, encrypted application backup includes original notes, corrections and source evidence. It needs an offsite copy, a separately held passphrase and a tested independent restore. The owner decides the acceptable interval between backups. [Recovery procedure](encrypted-recovery.md)

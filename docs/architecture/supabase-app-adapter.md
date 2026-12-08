# Server-side Supabase adapter

The private runtime calls two service-role RPCs, `ra_store_read` and `ra_store_write`, from the [server adapter](../../src/lib/supabase-document-store.ts). The selected profile fixes the project, dataset purpose and owner. A missing configuration, purpose mismatch or remote failure stops the operation. The adapter never switches to a different owner or local file to finish a failed request. [Storage and schema](personal-alpha-storage.md) · [Runtime profiles](../security/personal-alpha-access.md)

Each write supplies the revision it read. A confirmed revision conflict permits the adapter to reapply the domain mutation to fresh state, up to four attempts. A response lost after a write is a different outcome because the server may have committed. The adapter compares a readback to the expected revision and complete document before reporting success. A failed confirmation returns control to the owner.

Both SQL regression files use fictional records. The domain and transport tests cover corrupted state, concurrent updates, interrupted saves and recovery. The independent restore job runs the migrations on separate PostgreSQL instances. [SQL checks](../../supabase/tests) · [Adapter tests](../../src/lib/supabase-document-store.test.ts) · [Domain tests](../../src/lib/supabase-relationship-store.test.ts)

## Local writers and interrupted saves

For the fictional JSON store, each mutation acquires an exclusive `.data/relationships.json.lock` directory before reading. It syncs its private new file and renames it over the old file before releasing the lock. Independent overlapping writers receive a retry message. A crash can leave the directory in place. Stop all writers to that fictional checkout, preserve the dataset and any pending file, and have an operator inspect and move the stale lock aside before restarting. The app never decides a lock is stale from its age. JSON mode refuses a foreign purpose marker or malformed collection. Generic encrypted backup supports only the explicitly selected Supabase backend.

For Supabase, each field editor carries the value reviewed when the form opened. A revision conflict re-applies the edit to the latest record, and a change to that field opens the current values for review. An uncertain write acknowledgement triggers one read from the same profile. The app confirms only a matching revision and document. Otherwise it reports the save as unconfirmed, retaining scoped submission IDs for explicit retries.

## Application RPC deadlines

Each read, write and confirmation has its own 15-second deadline through response-body consumption. This gives a private remote endpoint time for a cold response while bounding how long an unanswered operation holds the single-worker mutation queue. A first-attempt mutation with an uncertain write can spend up to 45 seconds in database I/O. Explicit revision conflicts retain their existing four-attempt cap. These are application budgets, not measured live latency guarantees.

A read timeout before submission stops the write. A timeout after sending a write triggers one readback for the exact expected revision and document. A failed confirmation leaves the outcome uncertain. Check the saved relationship or retry with the original submission identity. The queue then admits the next operation. The ordinary interpretation POST and Gmail GET retain their existing policies; neither is repeated by this database adapter.

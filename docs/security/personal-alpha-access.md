# Personal-alpha access and privacy

The personal alpha serves one owner through the approved private Codespace and its loopback tunnel. A browser that reaches the app can act on the configured owner’s record. Keep the personal endpoint private and verify access from a signed-out browser after an authorized host change. A past port-visibility check does not establish current access. The personal Gmail callback uses localhost port 3001. Port 3000 is used for fictional development and port 3002 for isolated release rehearsals. [Gmail account binding](personal-gmail-import.md) · [Selected Granola permissions](selected-conversation-memory.md)

The private schema and its service-role RPCs restrict database access. The app still needs per-user authentication, authorization, revocation and data-separation tests before invitations. An owner-scoped database identifier alone cannot authenticate a visitor. Real data use, each provider connection and each permitted transfer require their own authorization.

## Guarded application profiles

Fictional development remains the default and uses the existing `RA_DB_OWNER_ID` and configuration. Do not modify or delete its records. Personal alpha is a separate, explicitly enabled, production-runtime profile. After review and owner opt-in, use an ignored mode-0600 `.data/personal.env` containing the following **placeholders**, not real values:

```
RA_DATASET_MODE=personal
RA_STORAGE_BACKEND=supabase
RA_PERSONAL_DATA_ENABLED=yes
RA_PERSONAL_SUPABASE_URL=https://<approved-project>.supabase.co
RA_PERSONAL_SUPABASE_SECRET_KEY=<private-server-secret>
RA_PERSONAL_DB_OWNER_ID=<new-distinct-UUID>
```

Keep configuration in its existing protected location. Use the owner's approved launcher and revision for the personal runtime. Build distributable output from reviewed source in an isolated directory. Load personal configuration only at runtime. The header displays the selected mode. The [fictional rehearsal](../product/relationship-depth-outcomes.md) starts a separate temporary instance.

The server selects distinct owner IDs and profile credentials, refuses matching UUIDs and mode mismatches, and marks a newly initialized personal document. Existing unmarked snapshots are fictional-only; a personal snapshot is never relabeled as fictional by the adapter. Automated tests clear inherited dataset settings, permit only fixture endpoints in the adapter, and refuse unmocked Supabase network requests. The backup CLI uses the same profile selection and checks the snapshot marker before export. To back up the selected personal dataset, use `npm run backup:personal -- --output FILE` (loads both private files and refuses to start if the selected profile is not personal). Continue storing the passphrase separately and copying the encrypted backup offsite.

The fixed server identity can address its configured owner and may hold broader database privileges. Keep the private tunnel, owner-controlled credentials and reviewed source. Coordinate any real activation, signed-out access check or offsite recovery drill separately with the owner.

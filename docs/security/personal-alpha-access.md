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

## One private local evaluation

The owner can review one authored Moment of up to 140 characters, one date from today through day 14, and one or two selected dated observations. A result is a point-in-time suggestion or silence. It uses the existing deterministic matcher on the private server. The pilot has no connector, model, sending action or background job. Source retention and the standing Home matching preference confer no evaluation authority.

**Before the first personal test**

1. Separately approve the exact full commit, its passing standard CI and independent restore drill, and a private evaluation of the chosen material. Keep the approved single-owner tunnel and signed-out access check. External users require a different access design.
2. The operator builds from a clean `git archive FULL_SHA` with Node 24, the lockfile and the reviewed production build. The archive stamps `scripts/local-evaluation-revision.mjs` with its originating SHA. Verify that value in the archive and use the server output from that archive. A normal unstamped checkout fails closed. Confirm the existing owner launcher can run this build with the matching stamped operator script and the same owner-only working directory. A launcher update requires its own approval.
3. Confirm that the existing personal Supabase project and dataset are the intended private store. The current read RPC returns the versioned document to the trusted runtime. The pilot locates the selected IDs, checks labels for ambiguous identity, verifies the exact statements at their sources, and projects just the approved evidence into judgment. A requirement for database-side row/field minimization would need a new reviewed RPC.
4. Choose a low-risk original Moment (an upcoming plan can first be saved in the ordinary authored Moment flow) and identify one or two known people's dated observations in Saved evidence. A fact needs one dated, attributable source with its matching pasted snapshot or Granola evidence span. Older records without that support cannot supply a candidate. Confirm relevance and any known corrections yourself. Also choose a control expected to stay quiet. Actual record coverage remains private and unmeasured.
5. Only after approval, the operator sets `RA_PERSONAL_LOCAL_EVALUATION=selected-v1` and `RA_PERSONAL_EVALUATION_REVISION=FULL_SHA` in the protected runtime configuration. Use the guarded production personal profile above, `CODESPACES=true`, telemetry disabled (`NEXT_TELEMETRY_DISABLED=1`), diagnostic tracing off, and the private localhost:3001 tunnel. The existing launcher must load those settings at runtime. Do not build with private configuration. The operator's private terminal issues one ten-minute code from the same working directory using the stamped script:

   ```sh
   NODE_ENV=production node --env-file=.env.local --env-file=.data/personal.env scripts/authorize-local-evaluation.mjs issue
   ```

6. In **Moments**, open **Evaluate one private connection** on the chosen note. Copy **Observation link** beside each chosen fact in the person’s Saved evidence, then enter the code, date and exact links on the Moment. **Review these sources** spends the code. Check the original wording, saved paraphrases, people and dates. **Withdraw permission** ends the review. To correct the selection or remove a supporting item, withdraw, end the ticket and review the revised selection with a new code. **Compare once privately** authorizes one comparison. Dismiss the result or leave the tab. A control needs a separate ticket.

**What persists.** The evaluation makes zero relationship writes. It creates two successive names for one mode-0600 file in the owner-only `.data` directory, `local-evaluation.allow` then `local-evaluation.used`. Its contents are the purpose/build/project/owner binding digest, random code digest and expiry. The code is printed only to the issuing terminal. The private browser has a secure HttpOnly, SameSite=Strict session cookie under `/moments`. The server worker holds the opaque session, review handle, selected IDs/date, grant and revision/basis until consumption, timeout or restart. A worker change loses the pending review. An expired file confers no authority and remains until the operator ends it. The relationship archive includes none of these files, the cookie, result or feedback. Other filesystem backup tools require separate operator review. A restored older document cannot issue a ticket.

**End or recover.** Run the matching command with `end` instead of `issue` to retire the ticket, including after a lost response. Close the result in the browser. For complete rollback remove both evaluation flags from the protected configuration and restart with the approved launcher. A new review needs a fresh code. The server rechecks the active grant and the original revision/selection on consumption. Any record write invalidates an open review, even an unrelated update. Revocation stops subsequent decisions. It cannot retract a result already seen. A reload, hidden tab, expiry or dismissal clears the local result. No database restore is needed to end an evaluation.

**Evaluate usefulness privately.** Check whether each source and date are accurate, the reason is concrete, the timing fits and the question would help. Was the connection unexpected? Was an obvious selected candidate missed? Did the control stay quiet? Stop on unsupported evidence. A sanitized report can say “dated project paraphrase matched; useful question; control quiet” or “related vocabulary, wrong activity.” Keep names, text, dates, IDs, links, codes and personal screenshots private. [Matcher measurements](../product/connection-judgment.md#local-pilot-measurements)

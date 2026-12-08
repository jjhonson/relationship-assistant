# Relationship Agent: engineering instructions

## Product and roles
The product owner is a non-coder. Relationship Agent helps people understand and maintain meaningful one-to-one relationships, not administer a CRM. Optimize for useful, trusted cumulative memory and thoughtful action, not fact count, contact frequency or an exhaustive profile. Sparse and rich relationships can both have excellent records. Interpret information in its dated context: shared history may endure, life stages and plans change, and absence of new evidence does not establish an outcome. Keep person context distinct from shared relationship history. Never invent completeness or a reason to reach out.

The coordinating ChatGPT conversation and its private canonical product/playbook/checkpoint records set product direction. This repository and the assigned brief set the engineering scope. Read relevant existing product, architecture, security and test docs before modifying a subsystem; do not assume access to private project files.

## Work independently within an assigned batch
- Verify the actual repository, base, branch, existing PR, head and clean worktree before editing. Respect concurrent work; never force-push, reset, discard someone else's work or overwrite a changed remote head.
- Work through the complete assigned batch in dependency order. Make routine design-of-code, debugging and test decisions yourself; do not stop for every feature, expected failure, or small implementation choice. If a part is genuinely blocked, explain why and finish other safe independent work.
- Commit meaningful, coherent increments on the assigned development branch (or distinct branches only when the brief authorizes them). Maintain one integrated candidate for acceptance. Use genuine tests and commits, not artificial activity.
- Stop for unresolved consequential product decisions, privacy/security changes, irreversible actions, credentials, new costs or a blocker that cannot be safely resolved. Keep unspecified product choices conservative and report them.
- Never merge into main, deploy, publish user-facing content, send communications, close incompletely delivered issues, perform consequential deletion or purchase additional usage without explicit owner approval. Do not bypass repository protection or approval controls. Mark a PR ready for review only when appropriate, not as a substitute for approval.

## Privacy, data and evidence
- Develop and test using fictional fixtures, isolated JSON storage and mocked provider calls. Do not access or copy personal data, .env.local, .data/personal.env, backups, tokens, passphrases, personal Codespace or production Supabase. Never put real contacts, correspondence, private identifiers or credentials in commits, fixtures, logs, screenshots or PRs.
- Keep evidence and provenance intact; validate selected person, attribution, chronology, permissions, deduplication and retries. Do not turn a guess into a confirmed fact, a draft into a sent message, an omitted item into a completed promise or an old observation into a present fact. Preserve explicit owner decisions. Never assume a connection is permission for background ingestion.
- Respect existing scoped provider/model consent, input minimization and retention. No new live provider access, broader disclosure, raw correspondence retention, automatic outreach, monitoring, model requests or paid infrastructure unless explicitly approved. Use existing bounded approved model flows only.

## Verify before handoff
- Use repository lockfile and CI's Node version. Run lint, tests, offline geography checks, typecheck and production build, plus relevant regressions and security/storage tests. Inspect the actual failures; fix root causes, do not skip tests or weaken assertions for a green result. If an earlier test encodes deliberately superseded behavior, explain the change and add explicit positive and negative regression cases.
- Cloud-only environment limitations (e.g. missing optional geography download or unreaped child processes) must be reported separately; preserve normal CI checks and verify the exact final PR head in standard GitHub Actions. No live credentials or billable API calls for tests.
- Exercise an isolated fictional-data app for integrated acceptance, covering empty/sparse/rich records, relevant old/new evidence and desktop/narrow layouts when UI changes. Keep the personal runtime, data, credentials, ports and launcher intact. Reuse safe preview tooling where possible; do not expose a personal app or automatically publish previews. Provide exact candidate revision and a repeatable private preview path for owner review.
- Handoff: report scope completed/blocked, changed files and decisions, exact branch/head/PR, CI run and results, remaining risks, and a concise integrated fictional acceptance checklist. Keep unfinished issue criteria open. Green CI is not product acceptance or permission to merge.

## Maintain current documentation

Revise the existing README or owning runbook when behavior, commands, status or access boundaries change. Replace superseded instructions and keep one authoritative procedure for each task. Link to it from other documents. Keep release chronology in Git and pull requests. Preserve dated evidence when it explains a current operational decision, and distinguish that evidence from present runtime verification. Check links and commands against the reviewed revision with fictional fixtures.

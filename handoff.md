# Handoff (2026-12-19)

User prefs: short plain replies, no filler, pick defaults and do. No Claude mention / Co-Authored-By / Claude-Session trailers in commits. Open PRs/merge only when asked. Rule 0: agent only sends TALLYREQUEST=Export, never writes to Tally.
Read first: CLAUDE.md, AGENTS.md, MEMORY.md, DECISIONS.md (next ID D57), WORKFLOW.md, agent/docs/a1..a3-report.md, D50-D56.
Dev branch: claude/amazing-keller-oskdw2 (restart from main). Repos: ta-data, ta-dashboard (ta-mcp retired).

## State
Main has local-only redesign Phase A: A0 spike, A1 encrypted store, A2 read-only query layer + IPC, A3 renderer UI. 1048 tests.

## Plan 0 debug: ROOT CAUSE FOUND (uncommitted in ta-data working tree)
Agent's ledger_groups request is fine. Hand-sent on DJ-PC it returns 28 groups.
Real TallyPrime 7 replies `<HEADER><STATUS>1</STATUS>` on SUCCESS too.
`checkAppError` (agent/src/tally/client.ts) and `parseEntity` (agent/src/tally/parse.ts) treated STATUS 1 as an error -> "application error (no description)".
Fix made: STATUS 1 is an error only if ERRDESC is non-empty, or the reply has no `<DATA>`.
Tests added in test/client.test.ts and test/parse.test.ts. Full vitest + tsc run just done; check it is green, then commit.

## Next
1. Commit the fix. Re-bundle on DJ-PC (`C:\Users\debaj\Tally-sync\plan0src`, git pull the fix; esbuild cmd in WORKFLOW/plan0 notes: `cd plan0src\agent; npx esbuild scripts/plan0/run.ts --bundle --platform=node --format=esm --target=node22 --outfile=C:\Users\debaj\Tally-sync\plan0\plan0.mjs`).
2. Run all 10 entities ONE AT A TIME: `$env:P0_ENTITIES='ledger_groups'; node plan0.mjs "Abc Company" plan0-out`. Stop at first error. Short timeouts. After any error send only a tiny known-good export (C:\Users\debaj\Tally-sync\a0\good.xml via a0\one.ps1). Never freeze Tally.
3. Compare to known data: ledgers Cash, Profit & Loss A/c, Test Bank, Test Customer A/B (Sundry Debtors), Test Supplier X (Sundry Creditors), Test Sales, Test Purchase. Vouchers Dec 2026: Sales 10000 (Cust A), Sales 5000 (Cust B), Purchase 7000 (Supplier X), Receipt 10000 (Cust A -> Test Bank), Payment 3000 (Supplier X from Test Bank). Tally exports debits as negative.
4. Fix mismatches TDD with small sanitized real-response fixtures. Write agent/docs/plan0-report.md. Update MEMORY.md, DECISIONS.md (D57+), WORKFLOW.md. Mirror decisions to all 3 repos.
5. A4: remove cloud code from agent (pairing, token store, uploader, queue, heartbeat, Connect screens); ta-dashboard becomes download site only; move SafeStorageLike out of src/cloud/tokens.ts.
6. A5: encrypted backup/restore with passphrase; uninstall keeps data (deleteAppDataOnUninstall false + prompt); prune sync_runs; record window failures via recordFailure.
7. Owed: Windows packaged-installer check; run Electron app for real on DJ-PC; optionally delete Supabase project tallysync-cloud; unsigned-installer note on download page.

## DJ-PC
TallyPrime 7, company "Abc Company" only, port 9000. Folder Tally-sync is attached via list_computer_folders + request_computer_folder (user approves). Node 26 + git there. Classifier blocks any Import/write to Tally; never work around.

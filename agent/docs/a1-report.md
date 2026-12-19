# A1 report: local store

Date: 2026-12-19. Branch `claude/amazing-keller-oskdw2`. Decisions: D52 (store design), D53 (wiring).

## Built
- `agent/src/main/store/migrate.ts`: versioned runner on `PRAGMA user_version`, one transaction per migration, refuses a newer database.
- `agent/src/main/store/migrations.ts`: migration 1 = v2 tables (0002/0003) in SQLite, no org_id, RLS, agents, pairing or `ingest_batch`. Money is INTEGER value x 10000.
- `agent/src/main/store/money.ts`: exact decimal-text to scaled integer, half-away rounding, cap 2^53-1 scaled.
- `agent/src/main/store/local-store.ts`: `openStore({path, keyHex})`, `LocalStore.writeBatch` (one immediate transaction: upserts by natural key, child replace, checkpoint `max`, `sync_runs` row; failure rolls back and stores one error row), `upsertCompany`, `checkpoint`, `recordFailure`, `selectAll` (reads only), `schemaVersion`. Batch limit 1000 records.
- `dbkey.ts`: async safeStorage API only (`isAsyncEncryptionAvailable`, `encryptStringAsync`, `decryptStringAsync`), own `AsyncSafeStorage` interface, `shouldReEncrypt` handled best-effort.
- `controller.ts`: `sink` + `onCompanies`; `tokens`, `pair`, `heartbeat`, `makeUploader` optional (cloud code kept, unused).
- `index.ts`: loads key, opens `tally.db`, wires the sink; error box and exit on failure.
- Packaging: dependency `better-sqlite3-multiple-ciphers` 13.2.0 exact; `npmRebuild: false`; `asarUnpack` of `prebuilds/win32-x64.node`; other prebuilds, `deps/`, `src/` excluded; esbuild external.

## Tests (real SQLite in temp dirs, no mocks of the database)
- Before: 797. After: **863 passed** (27 files). `npx tsc --noEmit` clean. `npm run build:main` clean.
- New: `store-migrate` (6), `local-store` (43), `controller-local` (6), `dbkey` (+3 and rewritten to async), packaging config (+4 in `installer-config`), build (+3: external module, bundle content, full start with fake electron).
- Tests were written first and seen failing (module missing / wrong behaviour) before each implementation.

## Checked beyond unit tests
- `electron-builder --win --dir` ran on Linux in this container: it did not rebuild, `app.asar.unpacked/node_modules/better-sqlite3-multiple-ciphers/prebuilds/win32-x64.node` is the only native file shipped.
- The compiled `dist/main/index.js` was started in a child process with a fake electron (async-only fake safeStorage, network blocked): it made `db.key` (wrapped, not plain) and `tally.db` (no SQLite header), and the file opens with the unwrapped key.

## Not verified
- Never run in real Electron 45 or on Windows: loading the `.node`, real DPAPI (`safeStorage` async calls), the NSIS installer, antivirus/SmartScreen. The A0 manual Windows checklist is still owed before anything ships.
- Speed in the real app: store writes are synchronous on the main thread (up to 1000 records per batch); fine in Node here, not measured in Electron.

## Open items / follow-ups
- `sync_runs` gets one row per batch every poll (steady poll re-sends masters and the current month). Needs pruning (A2 or A5).
- Window failures (Tally down, timeout) are not written to `sync_runs` yet; `recordFailure` exists for that.
- `sync.db` (window ledger, `node:sqlite`) is a separate plain file with company names, window keys and AlterIDs, no amounts. Candidate to fold into the encrypted store.
- A2 must divide money by 10000, and read sums safely (a SUM can exceed 2^53 only for absurd totals).
- Old cloud code (uploader, queue, pairing, tokens, heartbeat) is still present and tested; A4 removes it. UI still has Connect screens that can no longer be reached.
- The `uninstall` default (`deleteAppDataOnUninstall: true`) still deletes `tally.db` and `db.key`: A5 changes it (ruling 3).
- DECISIONS rows D52 and D53 are in `ta-data` only; the "same row in all 3 repos" rule means ta-dashboard needs them copied.

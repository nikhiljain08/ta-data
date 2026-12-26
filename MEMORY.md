# MEMORY.md — context memory (ta-data)

Update after every result. Mark unknowns "unverified".

## What this repo does (verified from code)
- v1 TallySync agent: Windows service that reads TallyPrime over HTTP/XML (`POST localhost:9000`) and syncs to PostgreSQL.
- Incremental sync by Tally `ALTERID`; max AlterID per entity per company is kept in `sync_checkpoints`.
- Streaming parse with `lxml.iterparse`. Upsert via repositories (bulk).
- Local control API (FastAPI, `127.0.0.1:8765`). Scheduler: APScheduler 3.x. Windows Service: pywin32. Packaged with PyInstaller (`tallysync.spec`, `install.ps1`).
- Owns the v1 DB schema (Alembic 0001 initial, 0002 purchase orders, 0003 fidelity upgrade; 18 tables per CLAUDE.md map).
- All 14 request templates in `app/xml/` use `<TALLYREQUEST>Export Data</TALLYREQUEST>` (read only). `tallysync_exports.tdl` defines the collections.

## Layout
| Path | Role |
|---|---|
| `app/main.py`, `app/agent.py` | CLI (click), composition root |
| `app/client/` | HTTP client (retry, stream), health checker |
| `app/xml/` | 14 XML request templates + TemplateEngine |
| `app/parser/` | iterparse parsers; `base.py` holds shared helpers (dates, Dr/Cr, cp1252, LINEERROR) |
| `app/models/db/`, `app/models/domain/` | SQLAlchemy models, Pydantic DTOs |
| `app/database/` | engine, session, bulk upsert, Alembic migrations |
| `app/repositories/`, `app/services/`, `app/sync/` | persistence, per-entity sync, SyncEngine |
| `app/scheduler/`, `app/api/`, `app/windows_service/` | jobs, control API, service |
| `app/tally_sdk/` | request builder helpers |
| `scripts/` | probe and field-audit scripts for live Tally |
| `tests/unit/`, `tests/mock_tally/` | tests, mock TCP server |

## How to run / test
See `WORKFLOW.md` (commands). Tests per CLAUDE.md snapshot: 262 passing (not re-run for this doc; unverified today).

## Findings (verified facts, fixes, gotchas)
- Tally returns HTTP 200 even on errors: check `<STATUS>1</STATUS>` / `<LINEERROR>`.
- Parsing was validated on live TallyPrime 7 (per CLAUDE.md). Earlier fixes (Jul 2026): TDL field access for voucher party/narration and ledger GSTIN/email/address, voucher sub-parts, negative amount parsing, upsert.
- Dec 2026 fix: `settings.py` falls back to the config DB URL when no keyring backend exists (5 tests added).
- Dec 2026 fix: `settings_customise_sources` signature matched to BaseSettings (mypy: `file_secret_settings`).
- Settings priority: init kwargs > env (`TALLYSYNC_`, `__` nested) > config.yaml > defaults. DB secret via keyring (service `tallysync`, user `db_url`).
- CI (`.github/workflows/build.yml`) builds the Windows exe on push to main; it does not run tests (unverified beyond this file read).

## Open gaps
- No v2 code here yet. Plan 2 Electron+TypeScript agent is planned in `agent/` (not built).
- Plan 0 (Tally trial checklist) must be run by the user on a Tally copy; D10 (inline collection, no TDL) is unverified on live Tally until then.
- `ta-dashboard/supabase/schema.sql` vs Alembic: no automated match check.
- RLS state in Supabase not recorded in any repo.
- `tests/integration/` is empty.
- No README in this repo.

## v2 rebuild status (this repo)
- TallySync v2 = self-serve cloud product for small businesses on Tally. Supabase-centric (Postgres, Auth, Edge Functions).
- Plan 1 cloud backend lives in `ta-dashboard/supabase/` (migrations 0001 tenancy, 0002 data, 0003 sync/ingest_batch; Tasks 4-6 pending: Edge Functions pair/ingest/heartbeat, rate limit, contract check).
- Plan 2 desktop agent (Electron + TypeScript) planned in `ta-data/agent/`, not built. This repo's Python code is the v1 agent and its parsers are the reference for Tally field names.
- Specs outside repos: `/home/user/docs/specs/` (design, plan-0, plan-1, plan-2).
- Open PRs: ta-mcp #2, ta-data #1, ta-dashboard #1. Dashboard CI "Type check" fails from GitHub billing, not code.
- `ta-mcp` is retired (D49). No AI agent.

## Agent (v2, agent/)
- `agent/` = Plan 2 desktop agent (TypeScript strict, ESM, vitest). Task 1 done: scaffold, `src/config/defaults.ts` (all load-budget numbers), `src/tally/guard.ts` (`assertExportOnly`, Rule 0 write block, fail closed), source scan test.
- Run: `cd agent && npx vitest run && npx tsc --noEmit`. Electron/React/SQLite added by later tasks.
- Plan 2 Tasks 2-4 done: `src/tally/client.ts` (only file allowed node:http; guard runs first; localhost-only host unless `allowRemoteHost`; 256 MB response cap; errors in `errors.ts`), `decode.ts` (UTF-8 then cp1252, streaming decoder), `src/sched/governor.ts` + `clock.ts` (serial queue, duty wait as monotonic sleep, clamped durations, FakeClock), `requests.ts`/`entities.ts`/`parse.ts`/`values.ts` (inline Collection requests that pass the guard; saxes streaming parsers; `agent/contract/entities.schema.json` is a MANUAL copy of the dashboard file, byte-compare test skips if the sibling repo is absent).
- Unverified until the Plan 0 trial: native collection tag names, `<STATUS>1</STATUS>` as error (v1 rule), "company not open" wording, voucher GST details (not requested yet), booleans as native Yes/No.
- Parsed records use null for unknown scalars; the uploader must call `omitNulls` (contract schema has no nulls).
- Release: `scripts/release.sh` per repo (D28). Dry run by default; deploys only with explicit flags.
- Plan 2 Task 5 done: `src/sync/planner.ts` (`planInitial`, masters then month windows oldest first, `windowKey`), `store.ts` (`SyncStore`, SQLite ledger via `node:sqlite` loaded with `createRequire` because Vite cannot resolve it; D29), `runner.ts` (`Runner.runWindow`, `Batch` type, extra dep `guidOf`; steady mode uses `steadyUploadBatch`). Task 6 should import `Batch` from here or move it. Open: Electron's bundled Node may lack `node:sqlite`.
- Plan 2 Task 6 done: `src/cloud/queue.ts` (`BatchQueue`, bounded, push waits when full) and `src/cloud/uploader.ts` (`Uploader`: injected `fetch` and `mode`, pacing and retry rules in D30, token never in errors). The Uploader takes an extra `mode` option (not in the plan text) so initial/steady limits apply. Not yet wired to the Runner sink or Controller (Task 8). Tested against a fake cloud only, not the real `ingest`.
- Plan 2 Task 7 done: `src/cloud/pairing.ts` (`pair(baseUrl, code, device, {fetch, store})`), `tokens.ts` (`TokenStore`, `MemoryTokenStore`, `SafeStorageTokenStore` on an injected safeStorage-like object; Electron wiring is Task 8), `heartbeat.ts` (`Heartbeat.tick`, strict parse, D31), `src/log.ts` (redaction). Extra option `fetch` on `pair`/`Heartbeat` and `store` on `pair` (not in plan text). `Heartbeat` takes no Clock (no waiting inside it; the Controller owns timing). Fake cloud only; not run against the real `pair`/`heartbeat`.
- Plan 2 Task 8 done: `agent/src/main/controller.ts` (state machine, loops, wiring Runner -> `BatchQueue` -> Uploader, D32), `boot.ts` (single-instance lock + below-normal priority, injected `app`/`os`), `index.ts` and `tray.ts` (Electron wiring, compile-checked only, never run), `companies` entity and optional company in `buildCollectionRequest`, `SyncStore.forget/isInitialDone/setInitialDone`. 651 agent tests pass, `tsc` clean. `electron` installed as devDependency with `--ignore-scripts` (types only). Not verified: Electron runtime, `node:sqlite` inside Electron, real Tally `Company` collection field names (`StartingFrom`), steady-state method (placeholder).
- Plan 2 Task 9 done: `agent/src/renderer/` (Connect, ChooseCompanies, TallyOff, Home, App, Shell, styles, Vite build), `src/main/ipc.ts` (channel allow-list, handlers, preload API, secure window prefs), `preload.ts`, `Controller.snapshot()` (D33). 672 agent tests pass, `tsc` clean (covers renderer). Not verified: running inside Electron, real build output paths. Gaps: last sync and record counts are placeholders; no Open dashboard button.
- Plan 2 Task 10 done: `agent/electron-builder.yml` (NSIS per-user, no admin, fixed dir under %LOCALAPPDATA%, `verifyUpdateCodeSignature: true`, publish via GitHub releases), `src/main/updater.ts` (injected updater, only started when packaged, no downgrade/prerelease, logs no raw error text), `scripts/footprint.ps1 -TallyDir` (read-only hash before/after install/after uninstall), `.github/workflows/agent.yml` (test then tag-only Windows build) (D34). 712 agent tests pass, `tsc` clean. Not run: electron-builder, the installer, `footprint.ps1`, the workflow (Actions billing blocked). Gaps: signing cert and secrets not set.
- Agent main-process build done (D35): `npm run build` in `agent/` = `scripts/build-main.mjs` (esbuild, CJS bundles `dist/main/index.js` + `preload.js`, nested `package.json` `{type: commonjs}`; electron, electron-updater, saxes stay external) then `vite build` to `dist/renderer`. `package.json` `main` = `dist/main/index.js`; `npm run dist` / `npm run package` call electron-builder after build (not run). `electron-builder.yml` `files` = `dist/main/**`, `dist/renderer/**`, `package.json`. `test/build.test.ts` builds main, checks `main` exists, glob coverage, `node --check`, preload requires only `electron`, and loads `index.js` with a fake electron (single-instance lock taken -> quits). 722 agent tests pass, `tsc` clean. Not run: Electron itself, electron-builder, a Windows install.
- Installer publishing done (D45): `agent/scripts/publish.mjs` (local, Windows) + `publish-lib.mjs` (pure helpers, `test/publish-lib.test.ts`). Publishes `TallySyncAgentSetup.exe`, `latest.yml`, `.blockmap` to public `nikhiljain08/tallysync-downloads`; stable URL `https://github.com/nikhiljain08/tallysync-downloads/releases/latest/download/TallySyncAgentSetup.exe`. `agent.yml` release job uses secret `DOWNLOADS_TOKEN`. Not run end to end: needs Windows, the downloads repo, a token and a signing certificate (unverified). electron-builder is not run in tests.
- Agent update UI done (D47): `updater.ts` state machine + `checkNow`/`installNow` (`started|busy|not-ready`), `Controller.canRestart()`, 3 new IPC channels, `renderer/UpdateBar.tsx` in Home (version, status, Check for updates, Restart and update). 759 agent tests pass, `tsc`, `build:main`, `build:renderer` clean. Not run: Electron itself, a real update download/install, signature failure path against a real release (state mapping tested with fakes only).
- Manual update mode done (D48): unsigned builds (no certificate will be bought) check GitHub releases of `tallysync-downloads` and tell the user to download; signature verification stays on, auto mode only for signed builds. `update-info.ts` (mode, fixed download URL, version compare copied from `publish-lib.mjs`, wider x.y.z), `release-check.ts` (the one fetch), `updater.ts` manual branch, channel `agent:update-download`, UpdateBar "Download update" + unsigned note. Mode baked by `build-main.mjs`; `publish.mjs --unsigned` builds manual. 788 agent tests pass, `tsc`, `build:main`, `build:renderer` clean (a signed env build was checked to bake `auto`). Over-install keeps userData per the NSIS templates (`--updated`), read from source, not run on Windows. Not run: Electron, electron-builder, a real GitHub API call, Windows SmartScreen flow.
- Local-only design approved 2026-12-19 (D50): data stays on the PC, encrypted local SQLite, IPC only (Phase A), group PC (Phase B). No cloud. Cloud code removed from the agent in A4 (D57).
- A0 spike done (D51, `agent/docs/spike-a0-encrypted-sqlite.md`): `better-sqlite3-multiple-ciphers` works in Node here (encryption, wrong key fails, no plaintext, WAL, small speed cost). Its npm tarball has a Node-API `win32-x64.node`. Not run in Electron or on Windows: unverified until a person does the checks in the doc. Spike code in `agent/spikes/a0/` (own package.json, not in `agent/package.json`). New `src/main/dbkey.ts` (`loadOrCreateDbKey`, `keyPragma`) not wired to anything yet.
- A1 local store done (D52), part 1: `agent/src/main/store/` (`migrate.ts`, `migrations.ts`, `money.ts`, `local-store.ts`). `openStore({path, keyHex})` opens the encrypted file, `LocalStore.writeBatch` upserts a batch in one transaction with the AlterID checkpoint (`max`) and a `sync_runs` row. Runtime dependency `better-sqlite3-multiple-ciphers` 13.2.0 (exact); `electron-builder.yml`: `npmRebuild: false`, `asarUnpack` of the win32-x64 `.node`, other prebuilds and `deps/`/`src/` excluded; esbuild keeps it external. `dbkey.ts` now uses the async safeStorage API. Verified with real SQLite in Node here; never run in Electron or on Windows.
- A1 part 2 (D53): the sync engine writes to the local store. `Controller` has `sink` + `onCompanies`; cloud deps are optional and unused; `index.ts` opens the encrypted store at start (async key load, error box on failure). Tests: 863 agent tests pass (baseline 797), `tsc` clean, `build:main` clean. A smoke test runs the compiled `dist/main/index.js` with a fake electron and checks `db.key` + an encrypted `tally.db` that opens with that key. `electron-builder --win --dir` ran on Linux here: the asar holds no native files, `app.asar.unpacked` has only `prebuilds/win32-x64.node`. NOT run: Electron itself, Windows, real DPAPI, the installer, loading the `.node` on Windows. Known gaps: `sync_runs` grows by one row per batch each poll (no pruning yet); `sync.db` is a plain separate file (company names, no amounts); window failures are not written to `sync_runs` yet.
- A2 query layer + IPC done (D54, D55; `agent/docs/a2-report.md`). `agent/src/main/query/*`: read-only connection to the encrypted store, KPIs (sales, purchases, margin, receivable, payable, cash/bank, stock value), "All companies" roll-up grouped by currency (never mixed), paged lists (ledgers, vouchers, stock items, purchase orders) with search/sort, detail views, sync health and freshness. Money returned as decimal strings (exact, BigInt sums). Store: migration 2 (`companies.currency`, `sync_runs` index), migration 3 (drill-down indexes), `LocalStore.setCompanyCurrency`. IPC: 5 `query:*` channels + preload methods, `{ok,data}|{ok:false,error}` replies. Tests: 863 baseline -> 988 pass (`npx vitest run`), `tsc --noEmit` and `build:main` clean. Not verified: real Electron, Windows, live Tally data (sign conventions and group names are from the old SQL); no UI uses it yet (A3). Open: nothing sets a company's currency from the UI yet (needs a settings write channel, A3/A5), `sync_runs` pruning.

## A3 dashboard UI (Dec 2026)
- Renderer dashboard in `agent/src/renderer/dashboard/` reads over the five `query*` IPC methods only (D56). Tests 1048 passing; never run in real Electron. Screenshots from the built renderer with a fake bridge: `agent/docs/a3-screens/`. Cloud Connect screens still present (A4).

## A4 cloud removal (Dec 2026)
- Agent cloud code removed (D57): no pairing, token store, heartbeat, uploader or queue; `Controller` needs a `sink`; Connect screen and `agent:connect` gone. Agent tests 1005 passing, tsc clean (run with `npm install --ignore-scripts`; the native sqlite build fails on Node 26 here). Still to do: `ta-dashboard` becomes a download site only (other repo); mirror D57 to the other 2 repos.

## A5 (Dec 2026)
- Encrypted passphrase backup/restore (`agent/src/main/backup.ts`, D58), Backup panel on the Agent page, uninstall keeps data (`deleteAppDataOnUninstall: false`), `sync_runs` pruning, window failures recorded. Uninstall prompt not built (needs custom NSIS). 1021 agent tests passing; Electron dialogs/relaunch never run for real.

## Download-only dashboard (Dec 2026)
- `ta-dashboard` is a one-page download site (D59): Supabase, auth, org/client pages, Edge Functions, `supabase/` and the `backend` CI job are gone. Cross-repo map updated in both repos. v2 schema notes elsewhere in the docs are historical.

## First real install (Dec 2026)
- Installer built and installed on DJ-PC: window opens, Abc Company detected. Bug found and fixed (D60): the window missed the first state event and never showed the company choice. Added `agent:get-state`. Userdata folder is `%APPDATA%\tallysync-agent`.

## One local website (Dec 2026)
- No desktop window (D62): the agent is a tray icon plus a website on 127.0.0.1 (D61) that does setup, sync control, status, backup and the full dashboard. Opened in the default browser from the tray, on first run, or by a second launch. Single project: `ta-dashboard` is retired (D63; repo left untouched). Agent tests 1013 passing, tsc clean. Verified on DJ-PC (installer from `49c78ea`): agent runs from the tray, initial sync of Abc Company finished (25 windows, vouchers and purchase orders Apr-Dec 2026), site opens in Chrome from a second launch, and the owner confirmed the 5 test vouchers show in the dashboard. Not yet checked: Plan 0 full 10-entity comparison, backup/restore dialogs, uninstall.

## Plan 0 on live Tally (Dec 2026)
- Found: Tally (TallyPrime 7) crashes when a Ledger collection/object asks for OpeningBalance/ClosingBalance (D64). Collections for companies, groups, units, stock groups, godowns, voucher types and ledgers (without balances) are fine and match; vouchers and purchase orders sync (5 test vouchers shown).
- Fix: ledger balances now come from Tally's Group Summary report per group; verified live (Test Bank 7000 Dr, Test Customer B 5000 Dr, Test Supplier X 4000 Cr, Sales 15000 Cr, Purchase 7000 Dr). Debits are negative in Tally; dashboard sign bug fixed. Safety stop added (D65). Agent tests 1033 passing.
- Open: stock items (balance/rate/value not requested; needs Stock Summary on a company with stock), opening balances typed on ledgers (unverified), vouchers/PO field comparison write-up (`agent/docs/plan0-report.md` not written yet), reinstall and check the dashboard cards (receivable 5000, payable 4000, cash/bank 7000).

## Website is the original ta-dashboard UI, run locally (Dec 2026)
- `web/` first held the plain v2 pages (wrong look). Now it holds the v1 ta-dashboard UI (restored from ta-dashboard `0784c41^`) under `basePath /w`, cloud code removed, data through Next route handlers that call the agent (D66). Agent got two read-only queries (`group-sums`, `monthly`). Verified in the in-app browser against the live dev agent (real H. S. CONTRACTS + Abc data): dashboard, analytics, vouchers load, all `/w/api` routes answer. Static views removed; the agent panel (setup, pause/sync, companies, PIN, backup, updates, Tally log) lives on the Sync Center page; tray and `/` go to `/w/`. Unused devDependencies (react, vite, tailwind plugin, testing-library) remain in agent/package.json; purchase orders list empty for these companies (none synced); units, voucher types, versions and raw XML are empty (not kept locally); signed web-bundle download and web installer (later steps).

## Remote access idea (Dec 2026)
- Phone access through Tailscale is built (D72, D88): off by default, Settings > Open it on your phone. Agent stays on 127.0.0.1. Code: `agent/src/main/web/remote.ts`, `server.ts` (`visitor`), web `components/agent/remote-access.tsx`; tests `agent/test/web-remote.test.ts`. A new `/api` action is refused to remote devices unless it is added to `REMOTE_ACTIONS`. Not yet tried on a real Tailscale network. Setup steps: WORKFLOW.md.

## Web redesign Phase 0 done (Dec 2026)
- `web/src/lib/format/{money,date}.ts` (decimal-string money, Indian grouping, Dr/Cr, compact Cr/L, Tally `YYYYMMDD` dates, freshness) and `web/src/components/ui/{money,date-text,freshness,read-only-badge,state-block,page-header,kpi-card}.tsx`. Dev preview at `/w/dev/components` (404 in production). 37 vitest tests pass; `tsc` and `next build` clean. tsconfig target raised to ES2020 (BigInt). Old `formatCurrency` and `StatCard` untouched until their pages migrate (Phase 1+). Plan: `docs/superpowers/plans/2026-12-20-web-phase0-shared-components.md`. Next: Phase 1 (app shell).

## Web redesign Phase 1 done on the web side (Dec 2026)
- `web/src/lib/shell-state.ts` (`deriveShellState`) feeds the topbar `Freshness` chip and a one-line `ShellBanner` (syncing, stale, tally-off, never-synced) in `web/src/components/shell-status.tsx`; read-only cue under the company switcher. Checked on the mock agent (`/scenario/ok|tally-off|syncing`). 53 tests pass. Deferred: locked/expired pages (served by `agent/src/main/web/server.ts`) and command palette scope. Plan: `docs/superpowers/plans/2026-12-21-web-phase1-app-shell.md`. Next: Phase 2 (shared DataList, URL filters, CSV).

## Web redesign Phase 2 done in part (Dec 2026)
- Ledgers and Vouchers keep `type` and `q` in the URL (`useUrlState`, `replace`, search debounced 250 ms; pages wrapped in Suspense) and Export downloads a CSV of the rows on screen (`web/src/lib/csv.ts`: BOM, CRLF, quoting, formula guard). Checked on the mock agent: reload keeps filters, CSV row count equals screen rows. Amounts in CSV use `toFixed(2)` from numbers (lists still arrive as numbers, capped at 1000 rows). Removed the inert "New voucher" button (read-only rule). Deferred to 2b: shared `DataList`, server-side paging/CSV, per-currency totals. Plan: `docs/superpowers/plans/2026-12-21-web-phase2-url-filters-csv.md`. 68 tests pass.

## Web redesign Phase 3 done (Dec 2026)
- `web/src/lib/local/detail-adapt.ts` (tested) feeds the voucher and ledger routes with the old fields plus exact decimal strings (`*_text`, `balance`, `recent_vouchers`, `voucher_count`). Voucher page: Dr/Cr entries, inventory, GST, `BalanceCheck` (from the agent's `balance`; the mock books really contain a voucher off by 0.01, flagged), Print. Ledger page: closing/opening balance with Dr/Cr (`formatDrCr` takes Tally's signed text as is), recent vouchers, count. Versions and Raw XML tabs removed (data dropped, D43). Print hides the shell (`print:hidden`). Plan: `docs/superpowers/plans/2026-12-21-web-phase3-details.md`. Branch restarted from `main` after PR #13 merged. Mock agent gotcha: kill stale `next dev` before restarting (old proxy secret gives "Not signed in" 502). 74 tests pass.

## Web redesign Phase 4 done in part (Dec 2026)
- Dashboard rebuilt (`web/src/app/(app)/page.tsx`): `/api/data/kpi-groups` passes the agent's `KpiResult` through unchanged; one `KpiGroupBlock` per currency (never added together); stock shows "Not available yet" when zero; `needsAttention()` (failing/never/stale/overdrawn bank); monthly sales vs purchases chart (one currency only) and top parties. Dropped cloud-era parts (overdue customers, MoM deltas that were always 0, credit limit panel). Compact money now says "crore"/"lakh" (the "Cr" clashed with credit); legacy `formatCurrency(compact)` delegates to the shared helper. Mock books: Analytics "Total income" (from ledger closing balances) differs from Dashboard "Sales" (from vouchers): two definitions, to be settled in Phase 6. Known debt: Analytics, the monthly route and top parties still use floats; `needsAttention` per-company health is approximated (the web `/api/sync/health` is not per company). Plan: `docs/superpowers/plans/2026-12-21-web-phase4-dashboard.md`. 92 tests pass.

## Web redesign Phase 5a done (Dec 2026)
- D73: Customers/Suppliers are defined by usage (party on a live Sales/Purchase voucher; custom types count via parent). Agent: new read-only list kinds `customers`/`suppliers` (`agent/src/main/query/lists.ts`, tests in `agent/test/query-lists.test.ts`; 1003 agent tests pass, 1 pre-existing failure: `build.test.ts` needs the web build). Web: `/api/data/parties?kind=`, `useParties`, `PartiesView`; pages show billed total, Tally-signed balance with Dr/Cr, voucher count, last voucher, URL search, CSV. They do not tie to Dashboard Receivable/Payable (group based); the page says so. Old `customers`/`suppliers` routes and hooks stay until Reports (Phase 6). Next: 5b Stock and Purchase orders pages. Plan: `docs/superpowers/plans/2026-12-21-web-phase5-parties.md`. 97 web tests pass.

## Web redesign Phases 2b, 5b, 6, 7, 8 done (Dec 2026)
- Lists are paged, sorted, searched, totalled and exported (CSV) by the agent; a CSV over the size limit answers 413. Stock, purchase orders and their detail pages. Seven reports (D74, D75), Analytics from the agent, Companies page, command palette, Sync Center and Settings split, breadcrumb from `web/src/lib/nav.ts`. Unused v1 routes, hooks and components were removed.
- One voucher rule everywhere (D76), sync health rules (D77), purchase-order billing (D78). Agent migrations 4 (voucher flags index), 5 (`stock_synced_at`), 6 (`skipped_records`).
- Final review: 12 findings, all fixed with tests. Speed on 100,000 vouchers: worst voucher list 199 ms, customers 275 ms (limit 300).
- Accessibility check: `web/scripts/a11y-audit.mjs` (24 screens, light and dark, two widths); result in `docs/superpowers/notes/phase-8-audit.md`.
- Known limits: rows can shift between CSV pages if a sync writes during an export; stock and statements are checked on invented books only, the owner must compare one real company with Tally; layered install and update: see the next section.

## Redesign of five pages done (Dec 2026, D79)
- PR #14 (phases 2b to 8) is merged. After it: Dashboard, Analytics, Reports, Settings and Sync Center redesigned; new `company-sync-list.tsx`, `sync-advanced.tsx`; `stat-card.tsx` and `SyncHealthIndicator` removed; `useSyncHealth({ all: true })` ignores the picked company.
- `AnalyticsResult` grew: `previousFy`, `previousMonths`, `sales`/`purchases` comparisons, `topCustomers`, `topItems` (types mirrored in `web/src/lib/reports/types.ts`).
- Profit and loss reads only the income and expense ledgers' entries: all dates on 100,000 vouchers went from 916 to 142 ms; Analytics 400 ms.
- CI: the `Agent (v2)` test job always failed because `build.test.ts` needs the built website; the job now builds it first and also runs the website's tests.

## Full website revamp (Dec 2026, D89)
- Design canvas: "TallySync website redesign" (Claude Design), one board per page, taken from the built pages on the mock agent. Code: tokens in `web/src/app/globals.css`, shared pieces in `web/src/components/{ui,charts,shell,dashboard}`.
- New page or panel: use `Panel` + `PanelHeader`, `Pill`, `Segmented`, `Button`; no own colours, borders round panels or text under 12px. Entrance: `order` on `Panel`, or class `rise` with `--i`.
- `CountUpMoney` animates a plotted number but always ends on the exact decimal string. Sums on screen use `sumDecimal`, never floats.
- The dashboard's months come from the analytics report (both financial years), so the `monthly-revenue` route and hook were removed (the agent's `monthly` query stays).
- Removed: `use-sidebar-width.ts` (drag to resize). The rail's names are kept in `tally:rail-open`.
- Picked company survives a reload (D90): use `pickCompany` for a user's choice, `setCompanyName` only for the automatic one (`company-context.tsx`).
- Tables: `ui/data-table` (or `ui/white-table` for free layouts); detail pages: `ui/detail-page`; lists: `ui/list-page`. Screen titles in the import go through `Head`, which shows the steps under them.
- Checked: accessibility script 0 problems on 24 screens, 316 tests, production build. The import screens were seen only with invented replies: the mock has no `/api/import`.
- Dev server can keep an old `globals.css` after a big change: save the file again.

## Layered install and update (D67, D80), state on 2026-12-22
- Built and tested with the real build under a stand-in for Electron (`agent/test/update-e2e.test.ts`): website switched without a restart, broken website undone, broken agent undone with its data, good agent takes over. Settings shows the version of each part.
- Small installer built (D84). The CI job `Windows install test` runs it on a Windows Server 2025 machine with the real app and real Electron: changed answer and changed file refused, app installed, newest website and agent in use after about 35 s, uninstall keeps the data. No Tally there, and it is not a user's PC (no SmartScreen or antivirus check).
- Its first run found two faults, both fixed: the open app did not answer an installer that was run again (5 minutes of waiting), and a cut-off download stayed in the temp folder.
- Signing key made by the owner (D91): id `tallysync-1`, public half in `SHIPPED_KEYS`, private half only on the owner's computer. Not done: first releases are not published (0 rows in the release service on 2026-12-24).
- Installed copies from before the launcher cannot start downloaded parts: they need one new installer first.

## Opening and closing stock (D85, 2026-12-22)
- Built: `agent/src/sync/stock-dates.ts` (which days), `Runner.stockAsOf`, `Controller.readStockHistory`, `LocalStore.saveStockValue`, `query/stock.ts` (`periodStock`), migration 7. Page, CSV and Analytics show it. Tests: `agent/test/stock-history.test.ts`.
- **Unverified on live Tally:** (1) Stock Summary for a past day gives that day's value; (2) asked for the day before the books start, it gives the typed opening stock (if Tally answers with nothing, opening stock would show 0 and profit would be too high); (3) an item's changed valuation method is only noticed when it changes the opening value.
- To check: open Profit and loss in Tally for last year and for this year to date, compare Opening Stock, Closing Stock and Gross Profit.
- Fixed on the way: the pickers on every report page (period, dates, all companies, payable) did nothing, because several `useUrlState` setters in one handler overwrite each other. Use `useUrlPatch` for more than one key (`web/test/report-pickers.test.tsx`).

## Vouchers deleted in Tally (D86, 2026-12-22)
- Built: `Runner.voucherList`, `Controller.removeDeleted`, `LocalStore.missingVouchers`/`removeVouchers`/`voucherTouches`, `Runner.readVouchers`, `Controller.readLost`, migration 8 (tables rebuilt, double rows removed). Tests: `agent/test/deleted-vouchers.test.ts`.
- **Unverified on live Tally:** the list request (`FETCH GUID, AlterID, Date`) and how long it takes on a big company.
- Not covered: ledgers, stock items and other masters deleted in Tally stay in our copy.
- Vouchers are keyed by GUID now (D87); the old key (number, type) lost last year's vouchers where numbers start again in April. After the update the lost ones come back by themselves, 600 per sync cycle, so past figures rise for a while.

## "Matched with Tally" check (approved 2026-12-22, not built yet)
- Plan: compare GUID and AlterID of every voucher, and per ledger opening + our vouchers = Tally's closing; keep a full copy of a voucher before it is removed; Sync Center shows matched / not matched / not checked. Green only when proven.
- First evidence: `npm run tally:monitor` (`agent/scripts/plan0/monitor.ts`, read-only, not shipped; replaced the step-by-step `tally:watch`). It runs all day, keeps its own SQLite state, and records every new, changed, deleted and returned record with old and new field values, balances that move, changes that did not move the AlterID, AlterIDs that go down or are used again, and fields with data that the app does not read. `report.txt` has no names or amounts. Tested only against a fake Tally.
- `--all-fields` (off by default, needs COPY typed) asks for `*` one voucher at a time and a master as an object. Never tried on live Tally; balance fields crashed it (D64), so a kind that fails once is never asked again, also after a restart.
- Limits: a change made and undone between two looks is not seen; who made a change is not known; old values are known only for vouchers already read in full (newest first).
- Seen in other people's public Tally sync projects, **not verified by us**: a deletion is never reported by AlterID, so they compare full GUID lists; after a restored backup the highest AlterID can go down, and a new voucher can get the GUID and AlterID of a lost one (then GUID + AlterID is not enough, date, number and amount must be compared too); a ledger's AlterID does not move when only its vouchers change.
- To find out with the tool: does renaming a ledger change the AlterID of its vouchers? If not, our vouchers keep the old name.

## Excel importer (Dec 2026)
- D81/D83: Rule 0 has one exception, the Excel import. It is the website page Import (`web/src/app/(app)/import`), served by the agent (`agent/src/import/`, `/api/import/*`). The separate `importer/` app is gone. Tested only against a fake Tally; final review findings all fixed. Real-Tally trial (`docs/import-trial.md`) NOT done; dummy company only until it passes. Import XML tags, `LanguageName` alias read and voucher amount FETCH are unverified on TallyPrime 7.
- `agent/src/tally/guard.ts` still blocks all writes; the importer must not change it.

## Packaging (Dec 2026)
- D97: favicon = violet tile + white asterisk. Change `web/src/app/icon.svg`, then run `node scripts/make-favicon.mjs` in `web/` (writes `favicon.ico` and `agent/src/main/web/favicon.ts`); `agent/test/web-server.test.ts` fails if they drift. Since D99 the same script also writes the tray icons (`agent/src/main/tray-icon.ts`) and the Windows app/installer icon (`agent/assets/icon.ico`, 16-256 px; needs 256 for electron-builder). Fake electrons in agent tests must offer `nativeImage.createEmpty().addRepresentation`. `components-install` and `tally-monitor` tests can fail under full-suite load; they pass alone.
- D96: browser storage in components goes through `web/src/hooks/use-stored-value.ts` (`useStoredValue`, `useIsClient`; `useSyncExternalStore`), not `useState` + an effect. Write through its setter, not `localStorage` directly, or its in-memory copy goes stale. Node 22+ hides jsdom's storage in tests; `web/test/setup-storage.ts` puts it back. `next dev` 16.5 writes `web/AGENTS.md` by itself; it is not committed.
- D94: website tab title "TallySync" (`web/src/app/layout.tsx` metadata), same as the agent's pages. PIN page, expired link, "starting"/"not reachable" pages, website 404 and error screen now in the D89 look; icon rail no longer clipped at the top in short windows (`justify-center` removed from the nav). `agent/src/main/web/server.ts` keeps its own copy of the colours: change both when the tokens in `web/src/app/globals.css` change. Next.js updated 16.2.9 -> 16.5.3 (with eslint-config-next) for its critical advisories; build, pages and voucher detail checked on the mock agent. Lint errors and failing tests fixed 2026-12-26 (D96): website lint 0 errors, website tests 320/320, agent tests 1286/1286. `npm audit` still lists 25 other website packages (postcss, undici, zod, ...).
- D92: installed builds lacked the website's `node_modules` (dashboard stuck on "starting"); fixed in `agent/electron-builder.yml`. First Windows install-and-run check passed 2026-12-26 (unsigned 0.1.0, dashboard loads, data kept). Install agent deps with `npm ci --ignore-scripts` + `node node_modules\electron\install.js` (no Windows SDK here). A stale `web/.next/dev/types` breaks `next build`: delete `web/.next`.
- D93: 0.1.0 is published (unsigned) at `nikhiljain08/tallysync-downloads` tag `v0.1.0`; permanent link `releases/latest/download/TallySyncAgentSetup.exe` checked. Release service told too (owner ran `release-service/scripts/publish.mjs publish --installer ... --version 0.1.0`); `check-update` offers runtime 0.1.0, hash matches GitHub. The release signing key is at `C:\Users\debaj\tallysync-keys\release-key.pem` (outside the repo; back it up). No code-signing certificate yet.
- D98: the small installer (`agent/installer/Release.cs`) now downloads in up to 4 parallel byte ranges, falls back to one piece if the server ignores ranges, and reports progress every 200 ms. About 2x faster on the real file; needs a new release to reach users. Installers stay on GitHub (Supabase Free has a 50 MB file cap).
- 0.1.1 published 2026-12-26 (unsigned), built locally from `main` at `7b1433f`: parallel small installer (D98), TallySync icons (D97, D99), tab title, D94-D96 fixes. GitHub release `v0.1.1` (full installer 130 919 612 bytes, sha256 `47b8417c…`; small installer 43 KB) and release service (`check-update` offers runtime 0.1.1, key `tallysync-1`). `agent/scripts/.env.release` (git-ignored) now holds `SUPABASE_SERVICE_ROLE_KEY`; the GitHub upload still used the owner's `gh` login (no `DOWNLOADS_TOKEN` yet). Nothing is built on GitHub Actions (billing limit); `publish:local` builds and uploads from this PC.

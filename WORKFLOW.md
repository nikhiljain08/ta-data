# WORKFLOW.md — how work runs (ta-data)

## Branch and commit rules
- Branch: `claude/amazing-keller-oskdw2` (tracks `origin/claude/amazing-keller-oskdw2`). Do not push elsewhere.
- Commit or push only when the user asks. PRs only when the user asks.
- No secrets (`.env`, DB URLs, keys). `.gitignore` already covers `.env`, `*.key`, `secrets/`.
- Commit messages: short, say what changed.

## Pull / merge notes
- Open PRs into `main`: ta-mcp #2, ta-data #1, ta-dashboard #1.
- To sync: fetch the branch by name (`git fetch origin claude/amazing-keller-oskdw2`). If the remote is ahead, merge, do not rebase.

## Commands (ta-data)
```powershell
.venv\Scripts\pytest tests\unit\ --no-cov -v          # all unit tests
.venv\Scripts\pytest tests\unit\ --cov=app --cov-report=term-missing
.venv\Scripts\ruff check --fix app\
.venv\Scripts\ruff format app\
.venv\Scripts\mypy app                                  # strict (config in pyproject)
```
Build: `pyinstaller tallysync.spec` (CI: `.github/workflows/build.yml`, Windows, on push to main).

## Release (local)
- `scripts/release.sh [--tag] [--yes]`: v1 + agent checks; on Windows also builds the PyInstaller zip + sha256. Dry run by default (D28). Never touches Tally.

## Publish the Windows agent installer (local, D45)
- Why local: GitHub Actions is billing-blocked (D34). The `release` job in `.github/workflows/agent.yml` does the same once Actions works (secret `DOWNLOADS_TOKEN`).
- Setup once: public repo `nikhiljain08/tallysync-downloads`; `gh` CLI installed; copy `agent/scripts/release.env.example` to `agent/scripts/.env.release` (git ignored) and fill `DOWNLOADS_TOKEN`, `WIN_CSC_LINK`, `WIN_CSC_KEY_PASSWORD`.
- Run on Windows, from `agent/`, on a clean up-to-date `main`: `npm run publish:local` (`-- --version 0.1.N`, `-- --no-publish`, `-- --unsigned`, `-- --any-branch`).
- It builds, then `gh release create vX` with the `.exe`, `latest.yml`, `.blockmap` (on re-run: `gh release upload --clobber`). Prints the stable download URL.
- No certificate will be bought (D48): use `-- --unsigned`. That build is baked as manual update mode: installed agents show "Version X is available" and a Download update button; the user installs by hand (Windows warns: More info, Run anyway). A signed build (both `WIN_CSC_*` set, no `--unsigned`) is baked as auto.
- Never touches Tally.

## Fixes log (from `git log`)
| Date | Fix |
|---|---|
| 2026-12-19 | `agent/`: `agent:get-state` so a late window shows the right screen (D60) |
| 2026-12-19 | `ta-dashboard`: download-only site, Supabase/auth/org pages/`supabase/` removed (D59) |
| 2026-12-19 | `agent/`: A2 read-only IPC: `CHANNELS.query` (5 channels), `registerIpc(.., queries)`, preload `query*` methods, `openReader` wired in `index.ts` (D55) |
| 2026-12-19 | `agent/`: A2 query layer `src/main/query/*` (read-only connection, KPIs, roll-up per currency, lists, details, sync health), migrations 2 and 3, `setCompanyCurrency` (D54). Report: `agent/docs/a2-report.md` |
| 2026-12-19 | `agent/`: A3 dashboard UI `src/renderer/dashboard/*` (overview, 4 lists, details, sync health, company switcher, 5 s health poll), wired in `App.tsx` (D56). Tests: `ui-format`, `ui-route`, `ui-dashboard`. Report: `agent/docs/a3-report.md` |
| 2026-12-19 | `agent/`: A5 passphrase backup/restore, uninstall keeps data, `sync_runs` pruning, failed windows recorded (D58) |
| 2026-12-19 | `agent/`: A4 agent part: cloud code, Connect screen and `agent:connect` removed; `Controller` needs a `sink` (D57) |
| 2026-12-19 | `agent/`: A1 sync wiring: `Controller` `sink` + `onCompanies`, cloud deps optional, `index.ts` opens the encrypted store, build smoke test with fake electron (D53). Report: `agent/docs/a1-report.md` |
| 2026-12-19 | `agent/`: A1 local store: `src/main/store/*` (migrations, money, `LocalStore`), `better-sqlite3-multiple-ciphers` 13.2.0, packaging config (`npmRebuild: false`, asarUnpack, prebuild excludes), `dbkey.ts` on async safeStorage (D52) |
| 2026-12-19 | `agent/`: A0 spike encrypted SQLite: `docs/spike-a0-encrypted-sqlite.md`, `spikes/a0/spike.mjs`, `src/main/dbkey.ts` + `test/dbkey.test.ts`; D50, D51 |
| 2026-12-19 | `agent/`: manual update mode for unsigned builds: `update-info.ts`, `release-check.ts`, updater manual branch, `agent:update-download`, UpdateBar Download button, `__UPDATE_MODE__` baked by `build-main.mjs`, `publish --unsigned` = manual (D48) |
| 2026-12-19 | `agent/`: `scripts/publish.mjs` + `publish-lib.mjs` (`npm run publish:local`), publish target `tallysync-downloads`, stable installer name, `agent.yml` release uses `DOWNLOADS_TOKEN`, `publish-lib.test.ts` (D45) |
| 2026-12-18 | `agent/`: paced Uploader + bounded BatchQueue, `fetch` allow-listed only in `cloud/uploader.ts` (Plan 2 Task 6, D30) |
| 2026-12-18 | `agent/`: pairing, token store, heartbeat, redacting log; `fetch` allow-list now also `cloud/pairing.ts`, `cloud/heartbeat.ts` (Plan 2 Task 7, D31) |
| 2026-12-18 | `agent/`: window screens, IPC allow-list, sandboxed preload, Vite renderer build; react/jsdom/testing-library/vite devDependencies (Plan 2 Task 9, D33) |
| 2026-12-18 | `agent/`: NSIS per-user installer config, signed-only updater, `footprint.ps1`, `agent.yml` workflow; yaml, electron-builder, electron-updater deps (Plan 2 Task 10, D34) |
| 2026-12-18 | `agent/`: main-process build (`scripts/build-main.mjs`, esbuild devDependency), `main` in package.json, `build`/`dist`/`package` scripts, `files` globs, `build.test.ts` (D35). Run `cd agent && npm run build && npx vitest run && npx tsc --noEmit` |
| 2026-12-18 | `agent/`: Controller, boot (single instance, priority), tray, Electron main; `companies` request; `electron` devDependency (Plan 2 Task 8, D32) |
| 2026-12-17 | `agent/`: sync planner, SQLite window ledger, Runner with split-on-timeout (Plan 2 Task 5, D29) |
| 2026-12-17 | `agent/`: TallyClient + decode, Governor + clock, requests/entities/parse (Plan 2 Tasks 2-4); ajv dev dependency; contract copy in `agent/contract/` |
| 2026-12-17 | `agent/`: scaffold, DEFAULTS, `assertExportOnly` write block + source-scan test (Plan 2 Task 1) |
| 2026-12-17 | CLAUDE.md: cross-repo map added |
| 2026-12-17 | `settings.py`: `settings_customise_sources` signature matched to BaseSettings (mypy, `file_secret_settings`) |
| 2026-12-17 | `settings.py`: fall back to config DB URL when no keyring backend (5 tests) |
| 2026-07-02 | Amount parsing fix; voucher sub-parts and negative amounts; TDL field access (voucher party/narration, ledger GSTIN/email/address); upsert fix |
| 2026-12-19 | Agent update state + UI (D47) |
| 2026-06-30 | Track `tallysync.spec` for CI; pywin32 Windows-only dependency |
| 2026-06-29 | GitHub Actions Windows exe build; sync fixes |

## Subagent-driven flow
- Implementer -> reviewer -> fix loop, one task at a time.
- Ledger in `.superpowers/sdd/` (git-excluded; not present in this repo yet, unverified).
- Reviewer checks spec match and Rule 0 (exception: `agent/src/import/`, D81, D83) before approval.

## Update checklist (after each result)
- [ ] `MEMORY.md`: findings, open gaps, status
- [ ] `DECISIONS.md`: new decision row (see "Next ID" there) if any
- [ ] `WORKFLOW.md`: fixes log, pull notes
- [ ] Tests and lint run and reported honestly
- [ ] `CLAUDE.md` map still identical in all 3 repos
- 2026-12-19: AI agent and ta-mcp removed (D49).
- 2026-12-19: window and IPC removed; local website served by the agent (D61, D62); single project (D63).
- 2026-12-19: new installer installed on DJ-PC; sync done and the 5 test vouchers show in the browser dashboard (owner confirmed).
- 2026-12-19: Plan 0 live findings (Tally crash on balance fields, Group Summary route, sign fix, safety stop) in D64, D65. Never send a balance field to a Ledger or StockItem collection; Tally must be health-checked and one request sent at a time.
- 2026-12-19: `web/` Next app wired to the agent (D66). `agent` `npm run build` now also builds `web/` (`scripts/build-web.mjs`; first run does `npm ci` in `web/`). Run web tests with `npx vitest run` in `web/`. Agent tests: `npx vitest run --exclude test/build.test.ts` while a dev agent runs. After `npm run dev` the website is at 127.0.0.1:47650/w (sign in at / first). The v1 UI replaced the v2 pages the same day.

- To try the update check from source: `TALLYSYNC_UPDATE_DEV=1 npm run dev`; the Home footer shows "Upgrade available" when the release registry has newer layers. 
- 2026-12-19: website redesign mockups live in the Claude Design canvas "TallySync Website Redesign" (Dashboard, Vouchers list, Voucher detail, remote PIN page); responsive; invented data only. D72 (remote access) proposed, nothing built.
- 2026-12-20: web redesign Phase 0 built (shared formatters + components + dev preview page). Run `cd web && npx vitest run`; preview with `npm run dev` then open `/w/dev/components`.
- 2026-12-21: web Phase 1 shell states built. Try with the mock agent: `/scenario/tally-off` or `/scenario/syncing` on :47651 (see web/MOCK.md).
- 2026-12-21: web Phase 2 (URL filters + CSV for Ledgers/Vouchers) built. Test: `/w/vouchers?type=sales&q=x` on the mock agent, click Export.
- 2026-12-21: web Phase 3 (details + print) built; check with mock agent: open /w/voucher/<id> and /w/ledger/<id>, emulate print.
- 2026-12-21: web Phase 4 (Dashboard) built; check on the mock agent at /w/ with /scenario/ok.
- 2026-12-21: web Phase 5a (Customers/Suppliers by usage, D73) built; mock agent: /w/customers, /w/suppliers.
- 2026-12-22: web Phases 2b, 5b, 6, 7, 8 and the final review fixes. Run: agent `npx vitest run` (run `npm run build` once first, `build.test.ts` needs the web bundle), web `npx vitest run`, speed `cd agent && npm run mock:big`. Production-like mock: `cd web && npx next build`, then `cd ../agent && MOCK_PROD=1 npm run mock`. Accessibility: with that running, `node web/scripts/a11y-audit.mjs http://127.0.0.1:47651 http://127.0.0.1:47650/w`.
- 2026-12-22: five pages redesigned (D79). Look at them on the mock: `/w/`, `/w/analytics`, `/w/reports`, `/w/settings`, `/w/sync`. `npm run mock:big` now also times profit and loss and Analytics. CI runs agent and website tests on changes in `agent/` or `web/`.
- 2026-12-24: every page of the website restyled (D89). One person builds tokens, shared components and the shell first; then one agent per page group with a written brief and its own file list. Check: `npx vitest run`, `npx tsc --noEmit`, `node web/scripts/a11y-audit.mjs` on the mock.
- 2026-12-24: picked company remembered (D90). Check on the mock: pick another company, reload any page.
- 2026-12-26: signing key added (D91). Before publishing set `RELEASE_KEY_ID=tallysync-1` and `RELEASE_SIGNING_KEY` to the path of the private key. In Command Prompt use `%USERPROFILE%`: `$HOME` works only in PowerShell and puts the file inside the repo.
- Release one layer (D67, D80), on the developer's computer. Once: `node release-service/scripts/publish.mjs keygen --out <outside the repo>/release-key.pem`, add the printed public key to `SHIPPED_KEYS` in `agent/src/config/update-config.ts`, ship one new installer. Then: raise the version (`web/package.json` or `agent/package.json`), `cd agent && npm run build`, `node release-service/scripts/publish.mjs publish --dir agent/dist/web-app` or `--dir agent/dist/agent-layer` (`--dry-run` first). Publish the agent layer of every installer too: the server only knows what an agent offers from its published row. Build `web` on Windows if it ever gets native modules.
- `agent/test/update-e2e.test.ts` runs the whole update with the built app; it needs `npm run build:web` first.
- Release the app and the small installer (D84), on Windows, after the public key is in `SHIPPED_KEYS`: `cd agent && npm run publish:local -- --unsigned` uploads `TallySyncAgentSetup.exe` and `TallySyncSetup.exe` to GitHub, then prints the second command, `publish.mjs publish --installer ...`, which signs the version and tells the release service. Link for users: `https://github.com/nikhiljain08/tallysync-downloads/releases/latest/download/TallySyncSetup.exe`.
- `npm run build:installer` builds only the small installer. `.github/workflows/installer.yml` installs the real app on a Windows machine on every push that touches the agent, the website or the publish scripts, and keeps pictures of the window. Tests of the C# code (`agent/test/installer.test.ts`) need `mono-mcs mono-runtime` on Linux and are skipped without them; Windows always runs them.
- Stock value for past days (D85): `cd agent && npx vitest run test/stock-history.test.ts`. On the mock only B2 (the trader) has stock values, so its Profit and loss shows both stock lines and the others show the reason.
- Deleted vouchers (D86): `cd agent && npx vitest run test/deleted-vouchers.test.ts`. By hand: delete a voucher in a DUMMY company in Tally, press Sync now, see "deleted vouchers" in Sync Center's history.
- What Tally changes, field by field: on the PC with Tally, quit TallySync, then `cd agent && npm install && npm run tally:monitor -- "Company name" 20260401 20270331` (books start, year end). It only reads and runs until `q`; start it again to go on. Type a line to note what you did; `?` lists changes worth trying (only in a copy). Files in `agent/plan0-out/monitor-<company>/` (not in git): `report.txt` can be sent, `changes.txt` and `state.db` hold names and amounts and are NOT encrypted: delete the folder when done. Quit TallySync first also because a copy has the same company GUID, so test changes would sync into the real company's data.

## Phone access (D88)

1. Install Tailscale on the PC and the phone; sign in to both with the same account.
2. On the PC run `tailscale serve --bg 47650` (Settings shows the real port). It prints an address ending in `.ts.net`. Never use `tailscale funnel`: that is the public internet, and TallySync refuses it.
3. TallySync on the PC: Settings, set a PIN of at least 6 digits, then Remote access: enter the address and the PIN, Turn on.
4. Open the address on the phone and enter the PIN. The PC must be on.
5. Lost phone: Settings, Sign out next to it (or Turn off remote access), and remove it in Tailscale too.

First real try, check: the phone opens; Import is not in its menu; Sign out on the PC ends the phone's page; the PC still opens from the tray.

## Excel importer
- Code: `agent/src/import/` (tests `cd agent && npx vitest run test/import`), page `web/src/app/(app)/import`, views `web/src/components/import/`. Trial: `docs/import-trial.md`. Spec, screens, plan (first, separate-app version): `docs/superpowers/`.
- 2026-12-22 review fixes: preview id per tab; unclear replies are `unknown`; aliases, broken cells, date cells, commas, repeated numbers, numbering methods, amount FETCH.

## Website look
- 2026-12-26: tab title "TallySync" (was "Tally Analytics"); checked on the mock agent, dashboard and vouchers.
- 2026-12-26: D94 screens outside the website pages restyled; rail clipping fixed. Checked with the mock agent (`npm --prefix agent run mock`; `mock:data` rewrites the mock data files) and agent web tests (38/38).
- 2026-12-26: Next.js 16.5.3 (D95): `next build` passes; dashboard, vouchers and a voucher page load on the mock agent's production build (`MOCK_PROD=1`) with no console errors.
- 2026-12-26: D96 lint and tests green (website lint 0 errors / 4 warnings, website 320/320, agent 1286/1286); welcome flow checked on the mock agent: steps saved across a reload, dashboard keeps the PIN bar and does not jump to /welcome.
- 2026-12-26: D97 favicon; agent web tests 40/40; on the mock agent the website links `/w/favicon.ico` and `/w/icon.svg`, the agent serves `/favicon.ico` and `/favicon.svg`, all 200; readable at 16 and 32 px on light and dark.
- 2026-12-26: D99 tray and Windows icons. Real Electron loads the tray image (16 px, scales 1/1.5/2); icon pulled back out of `TallySync Agent.exe` (electron-builder `--dir`), `TallySyncAgentSetup.exe` (NSIS, `--prepackaged`) and the small `TallySyncSetup.exe`: all the new mark. Fake electrons in `build.test.ts` and `fixtures/fake-electron.cjs` now have `createEmpty`/`addRepresentation`. Agent suite 1288/1289 twice, a different load-sensitive test each time (`components-install`, `tally-monitor`); both pass alone.

## Packaging
- 2026-12-26: website `node_modules` now shipped in the installer (D92); unsigned 0.1.0 built with `publish:local --no-publish`, installed and opened on Windows.
- 2026-12-26: published unsigned 0.1.0 to `tallysync-downloads` (D93) with `publish:local -- --version 0.1.0 --unsigned`; release service then told by the owner; `check-update` offers runtime 0.1.0.
- 2026-12-26: small installer downloads in parallel parts (D98); `npx vitest run test/installer.test.ts` 14/14 on Windows, real 122 MB download 6.1 MB/s.
- 2026-12-26: published unsigned 0.1.1 from `7b1433f` to GitHub (`publish:local -- --version 0.1.1 --unsigned`) and to the release service (`release-service/scripts/publish.mjs publish --installer ... --version 0.1.1`); `check-update` offers 0.1.1, hash matches GitHub.

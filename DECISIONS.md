# DECISIONS.md — decisions log (ta-data)

Same 17 decisions, same numbering, in all 3 repos. Source: v2 design in `/home/user/docs/specs/`.

| ID | Decision | Why | Status |
|---|---|---|---|
| D1 | Keep 3 repos, do not merge. | Different runtimes/deploy targets (Windows agent, Next.js, Python SDK). | Active |
| D2 | No shared ta-core package; duplicate Tally XML plumbing (~400 lines) stays. | Owner rejected maintaining another repo. | Active |
| D3 | Rebuild the whole product from scratch as TallySync v2. | v1 had gaps in approach. | Active |
| D4 | Customers = small businesses on Tally wanting cloud dashboards; self-serve signup. | Target market. | Active |
| D5 | Read-only first. Write-back from cloud is not designed or approved. | Safety (Rule 0); revisit later. | Active |
| D6 | Architecture Option 1: Supabase-centric (Postgres + Auth + Edge Functions), dashboard on Vercel. | Least infra to run. | Active |
| D7 | Multiple Tally companies per customer organisation. | Customers run several companies. | Active |
| D8 | One accountant, one login, many client organisations. Roles owner/accountant/member; invites by email; RLS on org_id via is_org_member. | Accountants serve many clients. | Active |
| D9 | Desktop agent = Electron + TypeScript, with a window, automatic setup. | Easy install for non-technical users. | Active (not built) |
| D10 | No TDL file: collection definition sent inline in each Export request (as ta-mcp does). | No change to the customer's Tally setup. | Unverified on live Tally until Plan 0 trial |
| D11 | Rule 0 zero tolerance: only TALLYREQUEST=Export, guarded by one send function + unit test + CI source scan; never touch Tally files/tally.ini/folder; cloud has no commands table; heartbeat returns only {ok, settings}; updates signed only. | Accountant's Tally data must never be disturbed. | Active |
| D12 | Tally load budget: reads strictly serial; duty-cycle wait max(2d,0.5s) steady / max(4d,0.5s) initial; cap 500 records or 1 month per request; halve after >10s response, regrow after <2s; timeout 60s; backoff 30/60/120/300s; below-normal process priority; resumable windows. | Keep Tally responsive for the user. | Active |
| D13 | Postgres write load: batch 200 (max 1000), >=250ms between uploads; initial sync 1 upload in flight; steady state up to 4 parallel uploads of <=50 records polled every 5 min; cloud rate limit 4 batches/s/agent with 429+Retry-After. | Owner's concern is writes to Postgres, not Tally reads. | Active |
| D14 | AI agent is built last, read-only, from the cloud copy only. | Rule 0; depends on data being in cloud. | Active |
| D15 | ta-mcp stays as is (has write tools) and is not part of the product ("not integrated"). | Keeps Rule 0 intact for the product. | Active |
| D16 | Schema source of truth = ta-dashboard/supabase/migrations/ for v2; dates kept as YYYYMMDD text, amounts numeric(20,4); composite FKs (company_id, org_id). v1 Alembic in ta-data stays for the v1 agent. | One owner of v2 schema; v1 unchanged. | Active |
| D17 | Process: pairing = one-time 15-min code traded for per-org token stored as sha-256 hash, revocable; ingest idempotent, checkpoint in same transaction; SQL tests are plain SQL on local Postgres (no pgTAP, no Supabase CLI here); work done with subagent-driven development. | Secure, retry-safe, testable here. | Active |
| D18 | Edge Function handlers take injected deps (`handler(req, deps)`); only index.ts builds the real supabase-js client; Deno tests run the handlers against the real local Postgres | Real SQL paths tested without the Supabase stack | Active |
| D19 | Atomic pairing and rate-limit logic lives in service-role-only SQL functions (0004), one transaction each | Single-use code and counters cannot race | Active |
| D20 | Rate limit uses a fixed 1-second window (4 batches per window per agent), not a sliding window | Simple, one upsert; bursts across a boundary can reach 8 in 1s | Active |
| D21 | Heartbeat adds `agents.paused` (default false) and `companies.sync` (default true) in 0005, written only by service role / SECURITY DEFINER `heartbeat()`; authenticated has no UPDATE grant on them. Heartbeat response is exactly `{ok, settings:{paused, companies:[{guid,sync}]}}`, locked by a key-set test; max 100 companies per call; org comes from the token, never the body | Rule 0 (settings only, no work items); minimal flags to deliver the spec'd settings | Active |
| D22 | Heartbeat hardening (0006): duplicate guids in one list are deduped in SQL (last wins), an org is capped at 500 companies (over the cap raises SQLSTATE TS001, mapped to 400 `{error:"company limit"}`, whole call rolls back so `last_seen_at` is not stamped); `revoke_agent` search_path gets `pg_temp` | Heartbeat must not 500 on agent input; bound table growth per org | Active |
| D23 | Ingest record contract = per-entity zod record schemas in `_shared/entities.ts` (natural keys required, children as arrays), generated to `supabase/contract/entities.schema.json`; `scripts/check-contract.ts` fails CI if the JSON is stale or any field has no column in the migrated DB. Ingest validation itself stays loose (BatchSchema takes any records; SQL ignores unknown keys) | Agent repo copies the JSON and tests against it; drift between schema and contract is caught in CI | Active |
| D24 | `supabase/schema.sql` replaced by a pointer to `supabase/migrations/`; CI job `backend` uses a plain Postgres 16 service container + `run.sh` + deno (no Supabase CLI/Docker stack); `deploy` needs `[ci, backend]` | One schema source; same test method locally and in CI | Active (workflow not run on GitHub yet) |
| D25 | v2 migrations (`supabase/migrations/`) target a NEW Supabase project, never the live v1 project | Table names collide (v1 uses integer ids and the live v1 dashboard on main reads them) | Active |
| D26 | CI: job `backend` stays, but `deploy` needs `ci` only until `backend` has a first green run on GitHub (Actions billing is blocked); then add it back | Do not block v1 deploys on a workflow that has never run. Supersedes the `needs: [ci, backend]` part of D24 | Active |
| D27 | Agent Tally path: `send()` is guard-first and the only network code (source-scan test); response decode is UTF-8 then cp1252; Governor wait is a monotonic sleep from a clamped duration (`[0, timeout+5 s]`), never a wall-clock deadline; parser skips are reported through `onSkip`, never silent | Rule 0, no burst after clock jumps, no silent data loss. Add this row to the other two repos too | Active |
| D28 | Each repo has `scripts/release.sh`: runs checks, then deploys only with an explicit flag (default is a dry run; clean `main` required; asks before any push, tag or deploy). Dashboard: `--vercel`, `--supabase` (needs `SUPABASE_PROJECT_REF`, no default, ref typed back), `--tag`. ta-data: checks, Windows-only PyInstaller zip, `--tag`. ta-mcp: `uv build`, `--tag`, `--publish` | Owner wants releases deployable from a local machine. Never default a Supabase target (D25). A release never touches Tally (Rule 0) | Active; scripts dry-run tested here, deploy paths untested |
| D29 | Agent checkpoint is a window ledger in SQLite (`SyncStore`, `node:sqlite`), not one number. A window is marked done only after the sink resolved its last batch; a rejected sink means the window is redone fully (cloud upserts make that safe). Only the last batch of a window carries `max_alter_id` (others send 0). On a Tally timeout a dated window is split in two date halves (the way to ask for fewer records); undated windows retry up to 3 times | Crash or timeout mid-window must not lose or half-count data (Plan 2 Review Focus). The 256 MB buffered client stays, no streaming now. Voucher key unchanged | Active. `node:sqlite` needs Node 22.5+; check the Electron build's Node (Task 8) or swap to better-sqlite3 |

## How to add a decision
- Next ID is **D29**. Never renumber or reuse an ID.
- Add the same row to `DECISIONS.md` in all 3 repos.
- To change a decision, add a new row and mark the old one "Superseded by Dn".
- v1 architecture decisions in `CLAUDE.md` ("approved, do not revisit") still apply to the v1 agent.

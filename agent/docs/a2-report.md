# A2 report: query layer and read-only IPC

Date: 2026-12-19. Branch `claude/amazing-keller-oskdw2`. Decisions: D54 (query layer), D55 (IPC).

## Built
`agent/src/main/query/`
- `db.ts`: `openReadOnlyDb` (read-only file flag, `fileMustExist`, `PRAGMA query_only = ON`, same key as the writer) and the `Sql` statement cache (refuses any statement that is not a read).
- `index.ts`: `openReader({path, keyHex, now?})` returns the `Queries` object: `companies`, `kpis`, `list`, `detail`, `syncHealth`, `close`. Private connection field, no method takes SQL. Refuses a schema older than the app (open the writer first).
- `kpis.ts`: company list, KPIs and the per-currency roll-up. `lists.ts`: four paged lists. `details.ts`: four detail views. `health.ts`: sync health and freshness. `validate.ts`: input checks (`QueryInputError`). `money.ts`: exact formatting. `types.ts`: every request and response type (the A3 UI imports these).
`agent/src/main/store/`: migration 2 (`companies.currency`, index on `sync_runs`), migration 3 (indexes for ledger and stock item drill-down), `LocalStore.setCompanyCurrency`.
`agent/src/main/ipc.ts`, `index.ts`: five channels `query:companies`, `query:kpis`, `query:list`, `query:detail`, `query:sync-health`; preload methods `queryCompanies`, `queryKpis`, `queryList`, `queryDetail`, `querySyncHealth`; the reader is opened after the writer in Electron main and closed on quit. No HTTP server, no listening port.

## Contract in short
- **Money type:** decimal strings, 2 to 4 decimals (`"1234.50"`, `"-0.0001"`, `"1234.5678"`). Sums run in SQLite integers (exact int64) and BigInt; no float anywhere. Quantities and rates use the same format. The UI must format for display (the string is parseable but should not be summed as a number).
- **Replies:** `{ ok: true, data }` or `{ ok: false, error }`. Bad input (page size 0 or over 200, page over 100000, search over 100 chars, unknown sort key or kind, non-integer id, bad date) gives `ok: false` with a short message. Unexpected failure gives "Could not read the data.".
- **Scope:** `company` is a company id (number) or `"all"`. Every row carries `company_id`, `company_name`, `currency`.
- **Roll-up:** `kpis({company:"all"})` gives `companies[]` (one KPI row each) and `groups[]` (one per currency, sorted). A group's `totals` adds only companies of that currency that have synced (`syncedCompanyIds`); `totals` is null if none has. The UI must show one block per group and never add groups together.
- **KPIs:** sales, purchases, margin (sales - purchases), receivable, payable, cashBank, stockValue; `fy` gives the label and date range; `hasData=false` means the company never synced (zeros are not data).
- **Lists** (`kind` = `ledgers | vouchers | stock-items | purchase-orders`): 0-based `page`, `pageSize` (default 50, max 200), `q`, `sort`, `dir`, vouchers also `voucherType`, `dateFrom`, `dateTo` (YYYYMMDD), purchase orders `dateFrom`, `dateTo`. Response has `rows`, `total`, `totals` (per currency, over all matching rows; empty for ledgers) and `sortable` (the allowed sort keys). Order is the chosen sort then id, so it is stable. Offset paging, not keyset: a sync landing between two page requests can shift rows.
- **Detail** (`kind` = `voucher | ledger | stock-item | purchase-order`, `company`, `id`): `row`, `lists` (voucher: `ledgerEntries`, `inventoryEntries`, `gst`; purchase order: `items`; ledger and stock item: `recentVouchers`, newest 20, with `voucherCount`), voucher also `balance` (debit, credit, difference, balanced). `data: null` when not found or not in that company scope.
- **Sync health:** per company `status` (`ok | stale | failing | never`), `lastSyncAt` (data freshness), `lastError`, per-entity checkpoints and last run, row `counts`; overall `status` and `recentErrors` (20). Stale after 15 minutes by default (`staleAfterMs`, 1 ms to 7 days).
- **Ledger `balance`:** closing balance on the ledger's own side (negative = opposite side such as an advance or overdraft); `closing_balance` is the raw stored value. No Dr/Cr label is returned because the sign convention is unverified on live Tally.

## Read-only proof (tests)
- The raw handle refuses INSERT, UPDATE, DELETE, DROP, CREATE and a PRAGMA write; `readonly` and `query_only` are on.
- The class has exactly the six methods; hostile search text and sort keys change nothing (row counts checked on the writer afterwards); non-integer ids and scopes are refused.
- Source scan: no write verb, no `exec`/`transaction`, only two pragmas, never imports the writer, no `listen` or network import. (Checked that adding `DELETE` to a file makes the scan fail.)
- IPC: the only query channels are the five; none is named like a write; bad input gives `ok: false` and the data is unchanged.

## Tests
Before: 863. After: **988 passed** (35 files). `npx tsc --noEmit` clean, `npm run build:main` clean (preload bundle has no database code). New files: `query-money` (13), `query-readonly` (9), `query-kpis` (12), `query-lists`, `query-detail`, `query-health` (12), `query-source` (6), `ipc-query`, plus 3 in `local-store` and edits to `ipc.test.ts`. Real encrypted SQLite in temp dirs, seeded by `test/query-fixture.ts` (three companies in two currencies and one never-synced). Tests were written first and run red (module missing) before the code; four test expectations were corrected afterwards when my arithmetic in the test was wrong (fixture totals, an int64 overflow in a precision test), not the code.
Speed (one-off, 50,000 vouchers, 150,000 entries, Node here): KPIs 72 ms, voucher page 55 ms, sort by amount 77 ms, search 26 ms, ledger detail 28 ms, health 2 ms. Not measured in Electron.

## Not verified
- Never run in Electron or on Windows, and never against live Tally data. The KPI rules (group names `Sales Accounts`, `Purchase Accounts`, `Sundry Debtors`, `Sundry Creditors`, `Cash-in-Hand`, `Bank Accounts`; own-side balance rule; voucher types starting `Sales`/`Purchase`) are ported from the cloud SQL and from v1, not checked on a real company. Cash/bank and stock value are new and also unchecked.
- LIKE search is case-insensitive for ASCII only (SQLite); non-ASCII letters match case-sensitively.
- The financial year is fixed 1 April to today in the PC's local date, as in `org_kpis`.

## Needs for A3 (UI)
- Import types from `src/main/query/types` (type-only) and add the `query*` methods to `renderer/types.ts` (`PreloadApi` already has them).
- Nothing sets a company's currency from the window yet: `setCompanyCurrency` exists on the writer, but a settings write channel would break "IPC is read-only". Decide in A3/A5 (a separate, narrow `settings:set-currency` channel, or keep INR-only until Phase B).
- Format money in the UI from the strings (Indian grouping for INR, as `formatInr` in ta-dashboard). Show the FY label, `hasData=false` as "not synced yet", and one roll-up block per currency group.
- Refresh: the window has no push channel for data changes. Poll `query:sync-health` (cheap, 2 ms) and reload lists when `lastSyncAt` changes, or add an `agent:data-changed` out-channel later.
- Detail ids come from list rows (`id`); an id outside the chosen company scope returns `null`.

## Open items
- `sync_runs` grows by one row per entity batch per poll (A1 note): needs pruning (A5). Health reads `max(finished_at)` per company and the latest run per entity; both are indexed, but the table is unbounded.
- D54/D55 rows must be copied into the other repos' `DECISIONS.md` ("same row in all 3 repos"); `ta-dashboard` is not touched by A2.

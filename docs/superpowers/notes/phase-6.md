# Phase 6: Reports (notes for the lead)

Branch: `worktree-agent-a43b34e0b71a85a15`. Open question 1 in `docs/web-design-plan.md` is unanswered by the owner, so the plan's suggested fixed set was built. Nothing here changes Tally data (the query layer stays read-only: one new method, `report`, fixed SQL, bound parameters).

## Proposed D74 (decision row text)

> **D74 Reports (Phase 6).** Five fixed reports, all computed in the agent's read-only query layer (`query/reports.ts`, request kind `report`), never in the browser. Money is exact decimal text (BigInt on stored integers); companies of different currencies are never added (one total per currency). Scope is one company or "all". (1) **Trial balance by group**: per company and per ledger group (the ledger's own parent, no roll-up), the net of closing balances, shown as debit (negative in Tally) or credit (positive); totals per currency and, if debit differs from credit, the difference is shown and said. Current balances as of the last sync, no period. (2) **Day book**: live vouchers (not cancelled, not optional) in an inclusive YYYYMMDD range, oldest first, amount = the voucher's debit-side total; totals per currency and per voucher type; cancelled/optional vouchers are counted and listed as left out. (3) **Sales register** and (4) **Purchase register**: vouchers whose type starts with `Sales` / `Purchase`, same period rules; value = the voucher's entries on ledgers under Sales Accounts / Purchase Accounts with the overview's sign rule, so returns subtract and a register over a financial year equals the overview's Sales / Purchases figure; a second column holds the voucher's debit-side total (negative when the value is). (5) **Outstanding receivables and payables**: ledgers under Sundry Debtors / Sundry Creditors with a non-zero current balance; same side rule as the overview, so "outstanding" equals the overview's receivable/payable; opposite-side balances are advances, listed and totalled apart, never netted into outstanding. No ageing: the synced data has no bill dates. Registers, day book and outstanding page at 50 rows (max 200) with totals over all rows. CSV is made server side (the web route pages through the rows): plain decimals, a totals row per currency, refused (409) if the exact sum of exported rows differs from the query layer's totals. Print uses the browser's print with the shell hidden and light colours. Decided without the owner (open question 1): the set is the plan's suggestion; the owner may swap reports later.

## What was built

Agent (`agent/`):
- `src/main/query/reports.ts` (new), `types.ts` (`ReportRequest`, `ReportResult`, row and total types), `validate.ts` (`parseReportRequest`), `index.ts` (`report` method), `web/server.ts` (`report` added to `DATA_ROUTES` and the dispatch map).
- `web/server.ts` also: the dev-only HMR websocket proxy had no `error` handlers on its sockets, so a browser navigating away crashed the mock agent (EPIPE / ECONNRESET). Two one-line handlers added. Not used by the production build (dev app only).
- Tests: `test/query-reports.test.ts` (26 tests, fixture `query-fixture.ts` unchanged); `test/query-readonly.test.ts` method list now includes `report`; `test/web-server.test.ts` stub plus one route check.

Web (`web/`):
- `/reports` index (5 cards, each with the definition) and `/reports/{trial-balance,day-book,sales-register,purchase-register,outstanding}`, one page each. The old Reports page (fake report list) is gone. Nothing in Reports uses `useCustomers` / `useSuppliers` any more, so those hooks and `/api/data/customers|suppliers` can be removed by whoever finishes Phase 5.
- `src/lib/reports/{types,catalog,period,params,csv}.ts`, `src/components/reports/{report-tables,report-view}.tsx`, route `src/app/api/data/reports/[name]/route.ts` (JSON page, or `?format=csv`).
- `src/lib/csv.ts`: new `{decimal}` cell type so a negative amount is written exactly (the formula guard would otherwise prefix `'` to "-100.00").
- `/api/data/companies` now also returns `lastSyncAt` (ISO) and `hasData` (additive; the old `lastSync` display string is unchanged). `Company` has them as optional fields.
- Print: `print:hidden` on sidebar, topbar and the three banners (it was NOT already done on this branch), `.print-flow` so the page flows over several sheets, light colours forced in `@media print`, table header repeats on each sheet.
- Tests: `test/reports-lib.test.ts`, `test/report-tables.test.tsx`, `test/csv.test.ts` (decimal cells).

## Rulings

- One page per report (not tabs); the index is `/reports`. Parameters live in the URL: `period` (`fy` default, `last-fy`, `month`, `all`, `custom` with `from`/`to` as YYYYMMDD), `page`, `side` (`receivable` / `payable`), `scope=all`. The company comes from the global switcher; the page adds an "All companies" choice because the switcher is single-company.
- Default period is the financial year 1 Apr to 31 Mar (the full year, so future-dated vouchers inside it are included). The overview uses 1 Apr to today; they differ only if vouchers are dated in the future.
- Trial balance row = direct group, not rolled up into primary groups (a roll-up would double count or need a second table). The group path (from `ledger_groups`, then the unexported parent name) is shown under the name. A ledger with no group shows as "(no group)".
- Sign: debit iff the group's summed closing balance is negative (Tally convention), regardless of the ledger's deemed side. It is the group net, so opposite balances inside a group are netted. Outstanding uses the overview's deemed-side rule.
- Cancelled and optional vouchers are excluded from rows AND totals (so the CSV equals the screen); they are counted and shown as a note. A cancelled optional voucher counts as cancelled.
- The voucher-total column takes the sign of the sales/purchase value, so a return reduces both. A Sales-type voucher with no entry on a Sales Accounts ledger is listed with value 0.00.
- CSV is capped at 100,000 rows (413 with a message to narrow the period) and refused if rows and totals disagree (409). Trial balance has no paging and no cap.

## Gaps

- Mock books do not balance (A1: debit 5,11,04,93,546.00 vs credit 5,11,19,92,796.00, difference 14,99,250.00); the page says so. Tally's own trial balance includes items not synced (opening stock, profit for the period), so equality with Tally is not expected on real data either. "Totals match Tally on a known company" must be checked by the owner on a real company.
- No ageing, no stock value, no "as on date" for trial balance or outstanding (balances are current only). No Excel or PDF (CSV and browser print only).
- No drill-down from a trial-balance group to its ledgers; registers have no search or voucher-type filter. Rows link to `/voucher/<id>` and parties to `/ledger/<id>` (existing pages).
- The report itself distinguishes only never synced (StateBlock), empty, error and loading; syncing / stale / Tally-off come from the shell banner and the freshness chip.
- Dev only: Turbopack served a stale CSS bundle from an old `web/.next` (left by `next build`) until `rm -rf web/.next`. If CSS edits seem ignored under the mock, delete `.next`.

## How to test

```
cd agent && npm install && npx vitest run test/query-reports.test.ts && npx tsc --noEmit
cd web && npm install && npx vitest run && npx tsc --noEmit && npx next build
cd agent && MOCK_PORT=47950 MOCK_CONTROL_PORT=47951 MOCK_NEXT_PORT=3950 npm run mock   # open http://127.0.0.1:47951/open, then /w/reports
```

Independent check done against the saved mock books (`agent/mock-data/data/full/mock-contracts.json.gz`, read directly in JS with BigInt: no SQLite, no query layer), company A1, FY 2026-27:
- sales register: 5,643 vouchers, value 2,781,200,000.00, voucher total 3,281,816,000.00
- day book: 32,964 vouchers, 8,819,611,887.78
- trial balance: debit 5,110,493,546.00, credit 5,111,992,796.00
- receivables: 51 ledgers, outstanding 941,205,100.00, advances 0.00

All equal the report output exactly. The sales register value also equals the existing `/api/data/kpis` revenue figure.

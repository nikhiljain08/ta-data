# Stock Summary flag ("real zero")

**Problem.** An all-zero stock row was always "Not available yet" (D64), even after Tally's Stock Summary report was read (D68), so a real zero stock could not show. The web notes also still said TallyPrime "can crash" when asked for stock.

**Agent.**
- Store migration 5: `ALTER TABLE companies ADD COLUMN stock_synced_at TEXT` (nullable, additive).
- `LocalStore.applyBalances` stamps it, inside the same transaction, when `data.stock !== null` (a parsed Stock Summary reply, even an empty one). A skipped stock (`null`), a failed request (`refreshBalances` throws, nothing is applied) or a rollback leaves it as it was.
- `Runner.refreshBalances` already returns `stock: Map` (empty map for an empty reply) or `null` (skipped). `withStock` (the per-record path) does not stamp: the first sync always follows with `refreshBalances(..., includeStock=true)`, which does.
- Query layer (read only): `CompanyInfo.stockSyncedAt`, `CompanyKpis.stockSyncedAt`, `CurrencyGroup.stockSynced` (true only if ALL companies in the group have it, including never-synced ones), stock-items list rows and stock-item detail row get boolean `stock_synced` (join on `companies`).

**Web.**
- `stockCellState(row, synced)`: `values` | `nil` | `na`. `stockHasData` stays (sorting, detail) and is the first step of it.
- Stock list cells: Nil when synced, Not available yet when not. Totals show only if every row on the page is synced (`showTotals` accepts a function). Cells and note live in `components/stock-columns.tsx`.
- Dashboard stock card: value (0.00 is real) when `group.stockSynced`, else the old non-zero rule, else Not available yet.
- Wording: "Shown after the first full sync, from Tally's Stock Summary report." on the stock page, stock card hint and item detail.
- `list-route.ts` field allow-list now passes `stock_synced`.
- Mock agent: B2 Sample Traders is flagged as read, A1 Sample Contracts is not.

**Known limits.** Totals are decided from the rows on the current page, not the whole list. Dashboard: a currency group with any never-synced company shows "Not available yet" for stock. The detail page's opening values are never read from Tally, so they show as 0 once the company is synced.

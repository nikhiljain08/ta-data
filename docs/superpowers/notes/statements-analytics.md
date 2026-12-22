# Profit & loss, Balance sheet, Analytics (notes for the lead)

Plan: `docs/superpowers/plans/2026-12-22-statements-analytics.md`. Read-only (Rule 0): fixed SQL, bound params, no new request type to Tally.

## Proposed DECISIONS row

> **D7x Statements and Analytics.** Reports 6 and 7 (**Profit and loss**, **Balance sheet**) and the Analytics trends are worked out in the agent query layer (`query/statements.ts`, `query/analytics.ts`, request kind `report`), in BigInt on stored integers; the browser only formats. One statement per currency, never added across currencies. **P&L**: live vouchers (not cancelled, not optional, not order types) dated in the period, per ledger group, sub-groups rolled into their primary group once (Sales Accounts, Direct Incomes, Purchase Accounts, Direct Expenses, Indirect Incomes, Indirect Expenses); income credit-positive, expense debit-positive; gross = sales + direct income - purchases - direct expense, net = gross + indirect income - indirect expense; a loss keeps its sign (`netIsLoss`) and is labelled "Net loss". **Balance sheet**: current ledger closing balances (no period), assets = minus closing (debit), liabilities = closing (credit), under the primary groups Fixed Assets, Investments, Current Assets, Misc. Expenses (ASSET) | Capital Account, Loans (Liability), Current Liabilities, Branch / Divisions, Suspense A/c (reserved sub-groups are seeded in the agent, so they work if Tally did not export them); a group on the opposite side shows negative inside its section; the difference is shown, never forced to balance. **Stock caveat**: closing stock is not synced (D64), so gross and net profit can differ from Tally's, and profit for the period is not carried into capital on the balance sheet (the difference line is roughly that profit). **Analytics**: monthly sales, purchases, margin (current financial year, `monthly()` rule) plus four ratios as percent text with one decimal (half up): gross margin, net margin (P&L of the FY over P&L sales), receivable / sales, payable / purchases (overview figures); `null` ("—") when the denominator is 0. Old float `/api/data/analytics` and the P&L/Balance Sheet/Ratios tabs removed.

## Built

Agent: `query/statements.ts` (profitLoss, balanceSheet), `query/analytics.ts`, `money.ts` + `decimalToScaled`, `reports.ts` dispatch (`report()` now takes `now`), `types.ts`, `validate.ts` (dates now also allowed for `profit-loss`). Tests in `test/query-reports.test.ts` (44 in file).
Web: `statement-tables.tsx` (ProfitLossTable, BalanceSheetTable), `analytics/analytics-sections.tsx`, pages `/reports/profit-loss`, `/reports/balance-sheet`, Analytics page rewritten, catalog (7 reports), `csv.ts` (statement CSV + `totalsMatch` for both), route (`analytics` name served without catalog entry; 409 guard applies to statements), `useAnalyticsReport` hook replaces `useAnalytics`.

## Rulings (differ from the plan text)

- New code in new files (`statements.ts`, `statement-tables.tsx`) instead of growing `reports.ts` / `report-tables.tsx`, for easier merges.
- Order-type vouchers (`% order%`) are excluded from P&L, same as the registers.
- P&L counts all voucher types (journals, debit/credit notes), not only Sales/Purchase-prefixed types as the Dashboard does. A year with only Sales vouchers equals the Dashboard figure (checked on A1). Where journals post to income/expense ledgers P&L will exceed the Dashboard on purpose.
- Net/gross profit are signed strings; the UI shows the absolute value with "Net loss" / "Gross loss".
- Margins use the P&L sales total as denominator; receivable/payable ratios use the overview's `kpis` figures.
- `monthly-revenue` route and hook kept: the Dashboard still uses them.
- Ledgers whose group is under none of the listed primary groups (custom top-level group not exported) are not on the balance sheet; the difference line shows it.
- TDD: P&L and Analytics tests were run red first (Analytics against a stub). Balance sheet agent tests and the web tests were written first but the implementation already existed on their first run, so no red was observed for those.

## Verify (Task 6)

Independent BigInt check from `agent/mock-data/data/full/mock-contracts.json.gz` (plain JS, no SQLite, no query layer), company A1, FY 2026-27 (20260401..20270331), equal to the report exactly:
- sales 2,781,200,000.00; purchases 766,110,371.00; direct expenses 641,252,750.00; indirect expenses 158,055,000.00; gross profit 1,373,836,879.00; **net profit 1,215,781,879.00**
- balance sheet: assets 2,574,051,400.00; liabilities 765,100,796.00; difference 1,808,950,604.00
Sales equals the Phase 6 sales register value. All companies: INR and USD statements separate (INR net 1,804,475,606.20; USD net 401,500.00); CSV 200 for both statements (exact-sum guard passed).

## Gaps

- Two-currency Analytics only covered by the markup test, not seen in the browser (the switcher is single-company).
- Mock books do not balance, so the balance sheet shows a large difference line (expected; profit not carried).
- No closing stock, ageing, drill-down, comparison periods, Excel/PDF.

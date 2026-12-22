# Profit & loss, Balance sheet and Analytics trends: design

## Intent and why
The owner wants both Tally-style statements (profit and loss, balance sheet) and quick trends and ratios. Today the Analytics page does all of it in the browser with float sums (`web/src/app/api/data/analytics/route.ts`), cannot roll up custom sub-groups, and adds companies without regard to currency. That breaks the plan's money rules (decimal strings, no browser sums, currencies never added).

## Goals
- Reports 6 and 7: **Profit & loss** and **Balance sheet**, built in the agent report engine (`agent/src/main/query/reports.ts`) like the Phase 6 reports: exact BigInt sums, group tree with sub-groups rolled up, one result per currency, period in the URL, print, server-made CSV that must equal the totals.
- **Analytics** becomes trends only: monthly sales/purchases/margin chart, ratios (gross margin, net margin, receivable and payable as a share of sales), each worked out in the agent from the same figures. No accounting maths in the browser. It links to the two statements.
- Remove `/api/data/analytics` float maths and the P&L / Balance Sheet / Ratios tabs of the old page.

## Non-goals
- No closing stock (not synced, D64), no ageing, no drill-down, no comparison periods, no Excel/PDF export.
- No change to Tally data (Rule 0).

## Anti-goals
- A statement that looks like Tally's but silently differs. Where it can differ it says so on the page.

## Constraints
- Money and ratios are decimal strings from the agent (ratios as a percent string with 1 decimal, computed with BigInt); the browser only formats.
- Currencies are never added: one statement per currency.
- Dr/Cr never a bare minus (D64: Tally exports debit as negative).
- Read-only, fixed SQL with bound params.
- The statement figures must equal the Trial balance group totals for the same company and period (a test asserts it).

## Approaches considered
- A. Statements inside Analytics, agent does maths: no print/CSV, statements live in one place only.
- B. Keep web route, switch to BigInt: still no sub-group roll-up, accounting logic in two places.
- **C (chosen by the owner). Statements as Reports 6 and 7, Analytics = trends:** reuses the report engine, print, CSV and exact-sum check; keeps Analytics quick and visual.

## Design
**Agent (`reports.ts`, `types.ts`, `validate.ts`)**: two new report kinds `profit-loss` and `balance-sheet`, same request shape as `trial-balance` (company or all, dateFrom/dateTo for P&L; balance sheet is "current balances", like Outstanding). A third kind `analytics` returns the monthly series and ratios for the financial year.
- P&L sections by Tally primary group, sub-groups rolled up: Sales Accounts, Direct Incomes, Purchase Accounts, Direct Expenses (trading), Indirect Incomes, Indirect Expenses. Rows = groups with amount on own side; subtotals Gross profit and Net profit are exact sums. Amounts come from voucher entries in the period for the P&L (same rule as the Dashboard's sales and purchases) and from closing balances for the balance sheet.
- Balance sheet: Assets (Fixed, Investments, Current: Bank/Cash, Sundry Debtors, Stock-in-Hand, Deposits, Loans & Advances, other Current Assets) and Liabilities (Capital, Reserves, Loans, Current Liabilities incl. Duties & Taxes, Provisions, Sundry Creditors, Suspense). Shows the difference line when assets != liabilities + profit (honest, as the Trial balance does).
- Notes on the page: "Closing stock is not synced, so gross profit and net profit can differ from Tally's." Balance sheet adds "Profit for the period is not carried to capital here."

**Web**: two pages under `/reports/profit-loss` and `/reports/balance-sheet` using `report-view.tsx`/`report-tables.tsx` patterns, entries added to `lib/reports/catalog.ts`; CSV via the existing server route with the `Decimal` cell. Analytics page: KPI cards for ratios, monthly chart (single currency only; one chart per currency otherwise), links to the statements.

## Left to the builder
Exact group list and ordering within sections (follow Tally's default groups already used in `LEDGER_TYPES`/trial balance); layout details; chart styling.

## Tests
Fixture tests in the agent (sub-group roll-up, two currencies, net profit sign, cancelled/optional excluded, equals trial balance group totals); web markup tests; an independent BigInt check against the mock books as in Phase 6.

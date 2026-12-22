# Profit & loss, Balance sheet and Analytics trends Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native). Steps use checkbox syntax.

**Goal:** Reports 6 and 7 (Profit & loss, Balance sheet) are worked out in the agent with exact decimals; Analytics shows trends and ratios from the agent and does no accounting maths in the browser.

**Architecture:** Extend the Phase 6 report engine (`agent/src/main/query/reports.ts`): two new `ReportKind`s plus one `analytics` kind, same request/validation path (`validate.ts`, `types.ts`, `report` route). Web adds two report pages on the existing `report-view`/`report-tables` pieces and rewrites the Analytics page on the new result. The old `/api/data/analytics` float route and the P&L/Balance Sheet/Ratios tabs go.

**Tech Stack:** SQLite via the agent `Sql` helper, BigInt scaled money (`money.ts`: `parseScaledText`, `formatScaled`), Next.js 16, recharts, vitest.

**Spec:** `docs/superpowers/specs/2026-12-22-statements-and-analytics-design.md`; money rules in `docs/web-design-plan.md` §2.

## Global Constraints

- Read-only (Rule 0). Fixed SQL text, bound params only.
- Money and ratios are decimal strings from the agent; the browser only formats. No floats, no browser sums.
- Currencies never added: results are per currency.
- Debit is negative in Tally exports (D64): sign by group nature, never a bare minus; use Dr/Cr in the UI.
- Closing stock is not carried into the statements; the page must say so.
- Cancelled and optional vouchers are excluded from period figures.
- Statement figures for a company and period must equal the Trial balance group totals (same group tree, ledger own-side rule).

## Review Focus

- Ledger inside a custom sub-group rolls up into its primary group and is counted once.
- Two companies with different currencies produce two statements, never one sum.
- Company with no vouchers in the period shows an empty statement with zeros, not an error.
- Net loss shows as a loss (Dr/Cr side or "Loss" label), not as a negative profit.
- Balance sheet that does not balance shows the difference line; it never forces a balance.
- Ratio with a zero denominator shows "—", never NaN or a division error.

---

### Task 1: Agent profit & loss

**Files:** Modify `agent/src/main/query/{types,validate,reports}.ts`; Test `agent/test/query-reports.test.ts` (add a block; fixture `agent/test/query-fixture.ts`, add groups/ledgers/vouchers inside the tests where needed)

**Interfaces:**
- Produces: `ReportKind` gains `"profit-loss"`. `ProfitLossResult { kind: "profit-loss"; statements: { companyIds: number[]; currency: string; sections: { key: "sales"|"direct-income"|"purchases"|"direct-expense"|"indirect-income"|"indirect-expense"; label: string; total: string; rows: { group: string; path: string[]; amount: string }[] }[]; grossProfit: string; netProfit: string; netIsLoss: boolean }[] ; cancelledCount: number }`. Request uses the existing `company`, `dateFrom`, `dateTo` fields (default period like the registers).
- Rule: for each company, the amount of a section group = sum over live voucher ledger entries in the period of ledgers whose group is that primary group or below it, signed to the group's natural side (income groups credit positive, expense groups debit positive). Gross profit = sales + direct income − purchases − direct expense; net profit = gross + indirect income − indirect expense. Sum companies of one currency with BigInt.

- [ ] Write failing tests: sub-group rolls up once; return voucher reduces sales; cancelled/optional excluded; two currencies give two statements; loss gives `netIsLoss: true`; empty period gives zeros.
- [ ] Run, see red. Implement `profitLoss(sql, p)` in `reports.ts` with one recursive tree CTE (`UNION`, cycle-safe) reused from `treeCte`; wire into `report()` and `validate.ts`. Run, see green. Commit.

### Task 2: Agent balance sheet and the match-with-trial-balance test

**Files:** Modify `agent/src/main/query/{types,reports}.ts`; Test `agent/test/query-reports.test.ts`

**Interfaces:**
- Produces: `"balance-sheet"` kind, `BalanceSheetResult { kind; statements: { companyIds; currency; assets: Section[]; liabilities: Section[]; totalAssets: string; totalLiabilities: string; difference: string; balanced: boolean }[] }`, `Section` as in Task 1 (key = Tally primary group name). Current balances (no period), from ledger closing balances: asset groups (Fixed Assets, Investments, Current Assets incl. Bank Accounts, Cash-in-Hand, Sundry Debtors, Stock-in-Hand, Deposits (Asset), Loans & Advances (Asset)) shown on the debit side; liability groups (Capital Account, Reserves & Surplus, Loans (Liability) incl. Secured/Unsecured/Bank OD, Current Liabilities incl. Duties & Taxes, Provisions, Sundry Creditors, Suspense A/c) on the credit side; a group with a balance on the opposite side is shown negative under its section, not netted into another section.

- [ ] Failing tests: sections and totals from the fixture; difference line when unbalanced; **P&L section totals for a full-period request equal the Trial balance group totals for Sales/Purchase/expense/income groups** where ledger closing balances and entries agree (build such a fixture company inside the test).
- [ ] Implement `balanceSheet`; green; commit.

### Task 3: Agent analytics (trends and ratios)

**Files:** Modify `agent/src/main/query/{types,validate,reports}.ts`; Test `agent/test/query-reports.test.ts`

**Interfaces:**
- Produces: `"analytics"` kind, `AnalyticsResult { kind; groups: { currency: string; months: { month: string /*YYYYMM*/; sales: string; purchases: string; margin: string }[]; ratios: { grossMarginPct: string | null; netMarginPct: string | null; receivableOfSalesPct: string | null; payableOfPurchasesPct: string | null } }[] }`. Months are the current financial year (reuse `financialYear` and the monthly rule in `summary.ts`), per currency. Percent = BigInt ratio with 1 decimal ("32.5"), `null` when the denominator is 0. Net margin uses the Task 1 figures for the financial year; receivable/payable use ledger balances under Sundry Debtors/Creditors.

- [ ] Failing tests: month sums equal `monthly()`; percent rounding (half up) and zero denominator -> null; two currencies -> two groups.
- [ ] Implement; green; commit.

### Task 4: Web statement pages and catalog

**Files:** Modify `web/src/lib/reports/{catalog,types,csv}.ts`, `web/src/app/api/data/reports/[name]/route.ts`, `web/src/components/reports/{report-view,report-tables}.tsx`, `web/src/app/(app)/reports/page.tsx`; Create `web/src/app/(app)/reports/{profit-loss,balance-sheet}/page.tsx`; Test `web/test/reports-statements.test.tsx`

**Interfaces:**
- Consumes: result types from Tasks 1 and 2 (mirror them in `web/src/lib/reports/types.ts`).
- Produces: pages that render one block per currency: sections with group rows (indented by `path`), section totals, Gross profit / Net profit (or Net loss) line, and for the balance sheet assets | liabilities with totals and a difference line when unbalanced. Notes: "Closing stock is not synced, so gross profit and net profit can differ from Tally's." and, on the balance sheet, "Profit for the period is not carried into capital here." CSV: one row per group with section, group, amount as `{decimal}` cells plus total rows; the route refuses (409) when exported amounts do not sum to the totals, like the other reports.

- [ ] Failing markup tests: loss labelled as loss; unbalanced difference shown; two currencies give two blocks; notes present; no `Number(`/float on amounts (grep-style assertion on source is not needed).
- [ ] Implement, green, commit. Catalog gets the two entries (`hasPeriod` true for P&L, false for balance sheet) with plain definitions.

### Task 5: Analytics page on the agent result, remove float route

**Files:** Modify `web/src/app/(app)/analytics/page.tsx` (rewrite, keep recharts and the page's look), `web/src/hooks/use-tally-data.ts`, `web/src/lib/reports/types.ts`; Delete `web/src/app/api/data/analytics/route.ts`, `web/src/app/api/data/monthly-revenue/route.ts` after grepping users (Dashboard monthly chart: point it at the new `analytics` months or keep `monthly-revenue` if Dashboard still needs it); Test `web/test/analytics-view.test.tsx`

**Interfaces:**
- Consumes: `report` route with kind `analytics`. Chart values for plotting may convert decimal strings with `Number()` ONLY inside the chart data mapper; all displayed numbers are formatted from the strings (`formatCompact`, percent strings shown as is with "%").
- Produces: Analytics = one section per currency: monthly sales/purchases/margin chart, four ratio cards, links to `/reports/profit-loss` and `/reports/balance-sheet`. Empty/never-synced uses `StateBlock`.

- [ ] Failing tests: ratio card shows "—" for null; two currencies give two sections; links present.
- [ ] Implement; green; commit.

### Task 6: Verify on the mock agent

- [ ] `cd agent && npx vitest run && npx tsc --noEmit`; `cd web && npx vitest run && npx tsc --noEmit && npx next build` (only the known `build.test.ts` failure allowed).
- [ ] Independent check: compute P&L net profit and the sales total for mock company A1, FY 2026-27, with plain JS BigInt straight from the saved mock books (`agent/mock-data/*`), equal to the report output exactly. Record numbers in `docs/superpowers/notes/statements-analytics.md`.
- [ ] Run the mock agent and look (Playwright, own ports) at both statements (A1 and the multi-currency company if the mock has one), print preview, CSV row sums, and Analytics at 1280 and 1024 wide. Commit.

# Web Phase 4: Dashboard (and Analytics money) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native). Steps use checkbox syntax.

**Goal:** A Dashboard built on the new components: KPI cards per currency straight from the query layer's roll-ups (no browser sums), a "Needs attention" panel, monthly sales vs purchases chart, top parties; honest never-synced and no-stock states. Analytics money values use `Money`.

**Architecture:** One new pass-through route `/api/data/kpi-groups` returns the agent's `KpiResult` unchanged. A pure `needsAttention()` turns KPI result + sync health into a list of plain-words items (tested). `page.tsx` is rewritten small; the old cloud-era parts (greeting, overdue customers, credit limit panel, MoM deltas that were always 0) are dropped.

**Tech Stack:** Next.js route handler, react-query hook, recharts (already used), Phase 0 components.

**Spec:** `docs/web-design-plan.md` §7.2, §10 Phase 4.

## Global Constraints

- Money from the agent stays decimal strings; the browser never adds companies. Different currencies are separate blocks.
- Stock value shows "Not available yet" when the company has no data or the value is zero (D64: unfilled until the Stock Summary report ran).
- Read-only; every KPI card that opens a list links to an existing page.
- Never-synced companies show a `StateBlock`, not zeros.

## Review Focus

- Two currencies in "All companies" give two blocks, never one total.
- Company with `hasData:false` is listed in attention as "not synced yet", and its zeros are not shown as numbers.
- Overdrawn bank (`cashBank` negative) is flagged; zero is not.
- Chart with no months shows an empty state, not a blank frame.

---

### Task 1: `needsAttention` and kpi-groups route

**Files:** Create `web/src/lib/needs-attention.ts`, `web/src/app/api/data/kpi-groups/route.ts`; Modify `web/src/hooks/use-tally-data.ts` (add `useKpiGroups`); Test `web/test/needs-attention.test.ts`

**Interfaces:**
- Produces: `type AttentionItem = { id: string; level: "warn" | "danger"; text: string; href?: string }`; `needsAttention(input: { companies: { name: string; hasData: boolean; cashBank: string; lastSyncAt: string | null }[]; health: { companies: { name: string; status: "ok" | "stale" | "failing" | "never"; lastError: { message: string } | null }[] } | null }): AttentionItem[]`; `useKpiGroups()` returns `KpiResult` (type imported from agent types via a copy in `web/src/lib/kpi-types.ts`).

- [ ] **Step 1: Failing tests:** failing company → danger "…sync is failing: <message>" with href `/sync`; never → "…has not synced yet"; stale → warn "…data may be out of date"; cashBank `"-500.00"` → warn "…cash and bank is overdrawn"; `"0.00"` and `"1200.00"` → none; healthy → `[]`; health `null` → only overdrawn items.
- [ ] **Step 2:** `cd web && npx vitest run test/needs-attention.test.ts` → FAIL. **Step 3:** implement (string check for a leading `-` on a non-zero value). Route: `agentCall("kpis", { company: scope })` via `scopeOf`, return as is (`null` scope → `null`). **Step 4:** PASS + `tsc`. **Step 5:** commit.

### Task 2: Dashboard page

**Files:** Rewrite `web/src/app/(app)/page.tsx`; Test `web/test/dashboard-parts.test.tsx` for any extracted pure part (`KpiGroupBlock`)

**Interfaces:** `<KpiGroupBlock group={CurrencyGroup} companies={CompanyKpis[]} fyLabel={string} />` in `web/src/components/kpi-group-block.tsx`: heading "Currency INR · N companies"; 7 `KpiCard`s (Sales, Purchases, Margin, Receivable, Payable, Cash and bank, Stock value); `totals === null` → `StateBlock kind="never-synced"`.

- [ ] **Step 1: Failing tests** (`renderToStaticMarkup`): totals present → contains `₹` values and "Sales"; Stock zero → "Not available yet"; `totals: null` → "Not synced yet"; Margin negative uses Dr/Cr? (margin is sales minus purchases: show with `Money`, minus sign allowed since it is not a ledger balance) — assert `-₹`.
- [ ] **Step 2:** FAIL. **Step 3:** implement block; page = `PageHeader` (title "Dashboard", subtitle FY label, `Freshness`), one block per group, Needs attention card (links), monthly chart (reuse `useMonthlyRevenue`, recharts bar), top 5 debtors/creditors from `useDashboard` with `Money`. **Step 4:** tests, `tsc`, `next build` clean. **Step 5:** commit.

### Task 3: Analytics money

**Files:** Modify `web/src/app/(app)/analytics/page.tsx`

- [ ] **Step 1:** Replace `formatCurrency(...)` displays with `Money` (`String(value)`), keep charts; replace empty/never states with `StateBlock`. **Step 2:** `tsc && next build` clean. **Step 3:** commit.

### Task 4: Real run and wrap-up

- [ ] Mock agent: screenshots of Dashboard in `ok`, `never`, `syncing`, `tally-off`; "All companies" shows one block per currency if the mock has several. Update `MEMORY.md`, `WORKFLOW.md`, plan §10 Phase 4 row; commit and push.

## Self-review

Dropped on purpose: overdue-customer strip (needs ageing, not in the data), MoM/YoY deltas (always 0), credit limit. "Unbalanced vouchers" attention item needs a new agent query; deferred. Review Focus mapped to Task 1 and 2 tests.

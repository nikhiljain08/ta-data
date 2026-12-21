# Web Phase 3: Voucher and Ledger Details Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native). Steps use checkbox syntax.

**Goal:** Voucher detail shows ledger entries with Dr/Cr, GST, inventory and a debit-equals-credit balance check, and prints cleanly; Ledger detail shows its closing balance with Dr/Cr, opening balance, and recent vouchers with a voucher count.

**Architecture:** Move the agent-to-page mapping of the two detail routes into a pure, tested module `web/src/lib/local/detail-adapt.ts` that keeps the existing JSON fields (the vouchers list panel uses them) and adds decimal-string fields (`*_text`, `balance`, `recent_vouchers`). The pages render those strings with Phase 0 components. Versions and Raw XML tabs go (dropped data, D43).

**Tech Stack:** Next.js route handlers, React, vitest, Phase 0 `Money`/`DateText`/`PageHeader`.

**Spec:** `docs/web-design-plan.md` §7.4, §10 Phase 3.

## Global Constraints

- Money is a decimal string end to end on these pages; no summing or subtracting in the browser (the balance check comes from the agent's `balance`).
- Tally exports a debit balance as negative: ledger `closing_balance` text goes to `formatDrCr` as is; never a bare minus.
- Read-only: no edit/delete actions. Print is a browser print of the page.
- Existing list-panel fields (`ledger_entries[].amount` number etc.) stay unchanged.

## Review Focus

- Unbalanced voucher shows the difference and a warning, not a green tick.
- Voucher with no inventory/GST hides those blocks; cancelled voucher is labelled.
- Ledger with zero balance shows `0.00` without Dr/Cr; opposite-side (advance) balance is shown on its Tally side, not hidden.
- Ledger with no vouchers shows an empty state, not an empty table.
- Printing hides sidebar, topbar and banners.

---

### Task 1: Detail adapters

**Files:** Create `web/src/lib/local/detail-adapt.ts`; Modify `web/src/app/api/data/voucher/[id]/route.ts`, `web/src/app/api/data/ledger/[id]/route.ts`; Test `web/test/detail-adapt.test.ts`

**Interfaces:**
- Produces: `adaptVoucher(d: { row; lists; balance }, id: number, company: string)` returns the old fields plus `date_raw: string`, `balance: { debit: string; credit: string; difference: string; balanced: boolean }`, `ledger_entries[].amount_text: string`, `inventory_entries[].{quantity_text, rate_text, amount_text}`, `gst_details[].{taxable_text, igst_text, cgst_text, sgst_text}`. `adaptLedger(d: { row; lists; voucherCount }, company: string)` returns old fields plus `opening_balance_text`, `closing_balance_text`, `voucher_count: number`, `recent_vouchers: { id: number; number: string; type: string; date_raw: string; party: string; amount_text: string; side: "Dr" | "Cr"; is_cancelled: boolean }[]`.

- [ ] **Step 1: Failing tests** with a sample agent payload (invented): balanced voucher keeps `balance.balanced === true` and `amount_text` `"1180.00"`; unbalanced passes `difference` through; old `total_amount` number equals `num(balance.debit)`; ledger gives `closing_balance_text: "-120000.00"`, `recent_vouchers[0].side === "Dr"` when `is_deemed_positive`, `voucher_count`, missing `recentVouchers` → `[]`.
- [ ] **Step 2:** `cd web && npx vitest run test/detail-adapt.test.ts` → FAIL. **Step 3:** implement (pure; reuse `num`, `str`, `isoDate`); routes call the adapters. **Step 4:** PASS + `tsc`. **Step 5:** commit.

### Task 2: Balance check and voucher page

**Files:** Create `web/src/components/balance-check.tsx`; Modify `web/src/app/(app)/voucher/[id]/page.tsx`, `web/src/lib/domain-types.ts` (add optional new fields to `VoucherDetail`); Test `web/test/balance-check.test.tsx`

**Interfaces:** `<BalanceCheck balance={{debit,credit,difference,balanced}} />`: balanced → "Debit equals credit" with `Money` of debit; unbalanced → role `alert`, "Debit and credit differ by ₹X" using `Money` of `difference`.

- [ ] **Step 1: Failing tests** (`renderToStaticMarkup`): balanced text; unbalanced text contains `differ by` and the formatted difference, `role="alert"`.
- [ ] **Step 2:** FAIL. **Step 3:** implement; rewrite the voucher page: `PageHeader` (number, "Type · date · party", cancelled badge, Print button), `BalanceCheck`, ledger entries table (Ledger, Dr, Cr columns from `amount_text` and side), inventory table and GST table only when non-empty, voucher info card (company, narration, synced via `Freshness`-style text); remove Versions/Raw XML/Relationships tabs.
- [ ] **Step 4:** tests + `tsc` PASS. **Step 5:** commit.

### Task 3: Ledger page

**Files:** Modify `web/src/app/(app)/ledger/[id]/page.tsx`, `web/src/lib/domain-types.ts`

- [ ] **Step 1:** Header: closing balance `Money mode="drcr"` of `closing_balance_text`; opening balance row the same; keep Contact & tax card; add "Recent vouchers" table (date, type, number link to `/voucher/<id>`, party, amount with Dr/Cr) and "N vouchers in total"; empty state via `StateBlock kind="empty"`; remove Versions/Raw XML tabs.
- [ ] **Step 2:** `npx tsc --noEmit && npx vitest run` → clean. **Step 3:** commit.

### Task 4: Print

**Files:** Modify `web/src/components/sidebar.tsx`, `topbar.tsx`, `shell-status.tsx`, `agent-panel.tsx` (SetupBanner wrapper), `web/src/app/globals.css`

- [ ] **Step 1:** Add `print:hidden` to the sidebar root, topbar header and both banners; in `globals.css` add `@media print { body { background: #fff; color: #000 } }` and make the `main` scroll container not clip (`print:overflow-visible`).
- [ ] **Step 2:** `npx next build` → clean. **Step 3:** commit.

### Task 5: Real run and wrap-up

- [ ] **Step 1:** Mock agent: open a voucher and a ledger from the lists; screenshot; emulate print (`page.emulateMedia({media:"print"})`) and confirm sidebar absent; confirm balanced voucher shows the tick (find an unbalanced one if the mock has it).
- [ ] **Step 2:** Update `MEMORY.md`, `WORKFLOW.md`, plan §10 Phase 3 row; commit and push.

## Self-review

Coverage of §7.4: voucher header, entries Dr/Cr, inventory, GST, balance badge, printable; ledger group path (parent), balance with Dr/Cr, recent vouchers, count. Deferred: running balance statement (not derivable from stored data), "show all" vouchers link (needs list filter by ledger, Phase 2b).

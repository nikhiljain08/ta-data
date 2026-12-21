# Web Phase 0: Tokens and Shared Components Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the design tokens and the shared components (`Money`, `DateText`, `Freshness`, `StateBlock`, `PageHeader`, `KpiCard`, `ReadOnlyBadge`) plus a dev-only preview page, with unit tests for money and date formatting.

**Architecture:** Pure formatting helpers in `web/src/lib/format/` (no React, no floats, BigInt on decimal strings). Thin React components in `web/src/components/ui/` that only call those helpers. Tokens go in `globals.css` using existing CSS variables. A dev-only page shows every component in light and dark.

**Tech Stack:** Next.js 16 (app router, basePath `/w`), React 19, Tailwind 4, vitest (env node), lucide-react, existing `cn()` from `@/lib/utils`.

**Spec:** `docs/web-design-plan.md` (§2 rules, §5 principles, §10 Phase 0). Visual reference: Claude Design canvas "TallySync Website Redesign" (https://claude.ai/artifact/7kRwRrXdrGvS29ue3ngtaS).

## Global Constraints

- Money and quantities are decimal strings, never floats; never add numbers in the browser.
- INR only; Indian digit grouping (`1,20,000.00`); lakh/crore compact option.
- Dates are `YYYYMMDD` strings; no `Date` timezone conversion for Tally dates.
- Tally exports a debit as negative: show `1,20,000.00 Dr`, never a bare minus sign.
- Stock value with `hasData:false` shows "Not available yet", never zero.
- Different currencies are never added together.
- CSP `default-src 'self'`: no CDN fonts, scripts, images.
- Read-only site: no component may offer edit/create/delete of Tally data (Rule 0).
- Respect `prefers-reduced-motion`; both light and dark themes.
- Existing `formatCurrency` / `StatCard` stay untouched (other pages use them); migrate in later phases.

## Review Focus

- Very large amounts (more than 15 digits, beyond float precision) keep every digit.
- Negative zero / `"-0.00"` shows `0.00`, not `Dr`.
- Empty string, `null`, `undefined`, garbage (`"abc"`) show "—", never `NaN`.
- Rounding of 3+ decimal inputs (`"1.005"`) is half away from zero, no float drift.
- Invalid or zero dates (`"00000000"`, `"20261340"`) show "—".
- Future `lastSyncAt` (clock skew) shows "just now", not a negative age.

---

### Task 1: Money helpers

**Files:**
- Create: `web/src/lib/format/money.ts`
- Test: `web/test/format-money.test.ts`

**Interfaces:**
- Produces:
  - `type MoneyInput = string | null | undefined`
  - `formatDecimal(value: MoneyInput, decimals?: number): string` — Indian grouping, no symbol, no sign handling beyond `-`; default `decimals = 2`; invalid → `"—"`.
  - `formatMoney(value: MoneyInput): string` — `"₹1,20,000.00"`; negative → `"-₹1,20,000.00"`.
  - `formatDrCr(value: MoneyInput): string` — negative → `"… Dr"`, positive → `"… Cr"`, zero → `"0.00"`; no symbol.
  - `formatCompact(value: MoneyInput): string` — `>= 1e7` → `"₹1.23 Cr"`, `>= 1e5` → `"₹4.5 L"`, else `formatMoney`.

- [ ] **Step 1: Write failing tests** in `web/test/format-money.test.ts`:
  - `formatDecimal("1234567.5")` → `"12,34,567.50"`; `formatDecimal("999")` → `"999.00"`; `formatDecimal("0")` → `"0.00"`.
  - `formatDecimal("12345678901234567890.12")` → `"1,23,45,67,89,01,23,45,67,890.12"` (Review Focus: big numbers).
  - `formatDecimal("1.005")` → `"1.01"`; `formatDecimal("-1.005")` → `"-1.01"`; `formatDecimal("2.5", 0)` → `"3"`.
  - `formatDecimal("-0.00")` → `"0.00"`.
  - `formatDecimal("")`, `formatDecimal(null)`, `formatDecimal(undefined)`, `formatDecimal("abc")` → `"—"`.
  - `formatMoney("120000")` → `"₹1,20,000.00"`; `formatMoney("-500")` → `"-₹500.00"`.
  - `formatDrCr("-120000")` → `"1,20,000.00 Dr"`; `formatDrCr("120000")` → `"1,20,000.00 Cr"`; `formatDrCr("-0.00")` → `"0.00"`; `formatDrCr("abc")` → `"—"`.
  - `formatCompact("12345678")` → `"₹1.23 Cr"`; `formatCompact("450000")` → `"₹4.5 L"`; `formatCompact("99999")` → `"₹99,999.00"`; negative values keep a leading `-`.

- [ ] **Step 2: Run** `cd web && npx vitest run test/format-money.test.ts` → FAIL (module not found). (If `node_modules` missing, run `npm install` first.)

- [ ] **Step 3: Implement** the four functions in `money.ts`. Parse with a regex `^-?\d+(\.\d+)?$` (trim first); split integer/fraction strings; round by BigInt arithmetic on the digit string (half away from zero); group the integer part as last 3 digits then pairs. Never call `Number()` or `parseFloat()`. `formatCompact` compares with BigInt and builds the 2-decimal Cr / 1-decimal L value from integer division of the digit string (truncate, not round).

- [ ] **Step 4: Run** the same command → PASS.

- [ ] **Step 5: Commit** `git add web/src/lib/format/money.ts web/test/format-money.test.ts && git commit -m "web: add money formatting helpers (decimal strings, Indian grouping, Dr/Cr)"`

### Task 2: Date and age helpers

**Files:**
- Create: `web/src/lib/format/date.ts`
- Test: `web/test/format-date.test.ts`

**Interfaces:**
- Produces:
  - `parseTallyDate(value: string | null | undefined): { y: number; m: number; d: number } | null` — valid `YYYYMMDD` real calendar date only.
  - `formatTallyDate(value: string | null | undefined): string` — `"20260401"` → `"01 Apr 2026"`; invalid → `"—"`.
  - `formatAgo(iso: string | null | undefined, now?: Date): string` — `"just now"`, `"5 min ago"`, `"3 h ago"`, `"2 d ago"`; unparsable/null → `"never"`; future → `"just now"`.
  - `freshnessLevel(iso: string | null | undefined, now?: Date): "fresh" | "stale" | "never"` — `fresh` if under 6 hours old, else `stale`; null → `never`.

- [ ] **Step 1: Write failing tests** in `web/test/format-date.test.ts`: `formatTallyDate("20260401")` = `"01 Apr 2026"`; `"20240229"` valid, `"20230229"` → `"—"`; `"00000000"`, `"20261340"`, `""`, `null` → `"—"`; `formatAgo` with fixed `now` for 30 s → `"just now"`, 5 min, 3 h, 2 d, future timestamp → `"just now"`, `null` → `"never"`; `freshnessLevel` 5 h → `fresh`, 7 h → `stale`, null → `never`.
- [ ] **Step 2: Run** `npx vitest run test/format-date.test.ts` → FAIL.
- [ ] **Step 3: Implement** in `date.ts`. Month names in a const array (en-GB short). No `Intl`, no `new Date("YYYYMMDD")`; validate day against month length with leap-year rule.
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `git commit -m "web: add Tally date and freshness helpers"` (add both files).

### Task 3: Tokens

**Files:**
- Modify: `web/src/app/globals.css`

**Interfaces:**
- Produces CSS variables (light and `.dark`): `--ok`, `--ok-bg`, `--warn`, `--warn-bg`, `--info`, `--info-bg` mapped from the existing `--success*`, `--warning*`, `--danger*` set (aliases, no new colours), and Tailwind theme entries `--color-success`, `--color-success-bg`, `--color-warning`, `--color-warning-bg`, `--color-danger`, `--color-danger-bg` in the `@theme inline` block so classes like `text-success bg-warning-bg` work.
- Produces utility class `.num` check: confirm `.num` (tabular numbers) already exists in globals.css; if not, add `.num { font-variant-numeric: tabular-nums; }`.

- [ ] **Step 1:** Grep `.num`, `--success-bg` in `globals.css`; list which tokens already exist.
- [ ] **Step 2:** Add the missing `@theme inline` mappings and dark-mode values for `--success*`, `--warning*`, `--danger*` (copy the light hue, lower lightness for text, low-lightness bg).
- [ ] **Step 3:** Run `cd web && npx tsc --noEmit && npx next build` (or `npm run lint`) → no new errors.
- [ ] **Step 4: Commit** `git commit -m "web: expose status tokens to Tailwind (light and dark)"`.

### Task 4: Money and DateText components

**Files:**
- Create: `web/src/components/ui/money.tsx`, `web/src/components/ui/date-text.tsx`
- Test: `web/test/money-component.test.tsx`

**Interfaces:**
- Consumes: `formatMoney`, `formatDrCr`, `formatCompact`, `formatTallyDate` (Tasks 1, 2).
- Produces:
  - `<Money value={string|null|undefined} mode?: "full" | "compact" | "drcr" hasData?: boolean className? />` — renders `<span className="num">`; `hasData === false` renders `"Not available yet"` in muted text; `mode="drcr"` shows Dr/Cr.
  - `<DateText value={string|null|undefined} />` — renders `<time>` with `dateTime` ISO (`2026-04-01`) when valid, `"—"` otherwise.

- [ ] **Step 1: Write failing tests** using `react-dom/server` `renderToStaticMarkup` (vitest env node, no DOM needed): `Money` full/compact/drcr output strings; `hasData={false}` → contains `Not available yet` and not `0.00`; `DateText` valid → contains `dateTime="2026-04-01"` and `01 Apr 2026`; invalid → `—`.
- [ ] **Step 2: Run** `npx vitest run test/money-component.test.tsx` → FAIL.
- [ ] **Step 3: Implement** both components (server-safe, no `"use client"`).
- [ ] **Step 4: Run** → PASS.
- [ ] **Step 5: Commit** `git commit -m "web: add Money and DateText components"`.

### Task 5: Freshness, ReadOnlyBadge, StateBlock, PageHeader, KpiCard

**Files:**
- Create: `web/src/components/ui/freshness.tsx`, `read-only-badge.tsx`, `state-block.tsx`, `page-header.tsx`, `kpi-card.tsx`
- Test: `web/test/shared-components.test.tsx`

**Interfaces:**
- Consumes: `formatAgo`, `freshnessLevel` (Task 2), `Money` (Task 4), `cn`.
- Produces:
  - `<Freshness lastSyncAt={string|null} syncing?: boolean now?: Date />` — chip: green dot + "Updated 5 min ago"; amber "Updated 7 h ago — may be out of date"; grey "Never synced"; `syncing` shows "Syncing…" (a normal state, not an error).
  - `<ReadOnlyBadge />` — text "Read-only copy of Tally" with a lock/eye icon.
  - `<StateBlock kind="loading"|"empty"|"never-synced"|"syncing"|"stale"|"tally-off"|"error" title?: string hint?: string action?: ReactNode />` — default titles in plain words (e.g. "Tally is not open", "Nothing here yet", "First sync is running"); each has a `role` (`status` for loading/syncing, `alert` for error) and a default hint saying what to do next.
  - `<PageHeader title: string subtitle?: string actions?: ReactNode freshness?: ReactNode />`
  - `<KpiCard label: string value: ReactNode hint?: string loading?: boolean />` — wraps `Money` output; no click-to-edit.

- [ ] **Step 1: Write failing tests** (`renderToStaticMarkup`): `Freshness` for fresh / stale / never / syncing with fixed `now`; `StateBlock` for every `kind` contains its default title and the right `role`; `ReadOnlyBadge` contains `Read-only copy of Tally`; `PageHeader` renders title as `<h1>`; `KpiCard` `loading` renders skeleton without value text.
- [ ] **Step 2: Run** `npx vitest run test/shared-components.test.tsx` → FAIL.
- [ ] **Step 3: Implement** the five components using the status tokens (Task 3). `Freshness` and animation stay free of motion when `prefers-reduced-motion` (use Tailwind `motion-safe:` on any pulse).
- [ ] **Step 4: Run** the full suite `npx vitest run` → all PASS.
- [ ] **Step 5: Commit** `git commit -m "web: add Freshness, ReadOnlyBadge, StateBlock, PageHeader, KpiCard"`.

### Task 6: Dev preview page and phase wrap-up

**Files:**
- Create: `web/src/app/dev/components/page.tsx`
- Modify: `MEMORY.md`, `DECISIONS.md` (only if a decision was made), `WORKFLOW.md`, `docs/web-design-plan.md` (§10: mark Phase 0 DONE)

**Interfaces:**
- Consumes: all components from Tasks 4–5.
- Produces: route `/w/dev/components` that calls `notFound()` when `process.env.NODE_ENV === "production"`; shows every component and every `StateBlock` kind with sample invented data (no real names), light and dark via existing theme toggle.

- [ ] **Step 1:** Implement the page (server component; sample values like `"120000"`, `"-4500.5"`, `"12345678"`, one `hasData={false}` example, dates `20260401` and `00000000`).
- [ ] **Step 2: Verify** `cd web && npx tsc --noEmit && npx vitest run` → clean and all PASS.
- [ ] **Step 3: Run the real app:** `cd agent && npm run mock` (see `web/MOCK.md`), open `http://127.0.0.1:47651/open`, then visit `/w/dev/components` in light and dark; screenshot with Playwright (`deviceScaleFactor: 1`); confirm no external network requests.
- [ ] **Step 4:** Update `MEMORY.md`, `WORKFLOW.md`, and `docs/web-design-plan.md` Phase 0 row; add a `DECISIONS.md` row only if tokens or API shapes changed from this plan.
- [ ] **Step 5: Commit** `git commit -m "web: phase 0 preview page and docs"`. Push only when the user asks.

---

## Self-review

- Spec coverage: §10 Phase 0 list (`Money`, `DateText`, `Freshness`, `StateBlock`, `PageHeader`, preview page, unit tests for money/date) → Tasks 1–6; `KpiCard`, `ReadOnlyBadge` added from §7 usage. Global rules (decimal strings, Dr/Cr, hasData, CSP, read-only) are in constraints and tests.
- Review Focus items each map to a test: big numbers, negative zero, garbage input, rounding (Task 1); invalid dates, future time (Task 2).
- Types: `MoneyInput`, `formatDecimal/Money/DrCr/Compact`, `formatTallyDate`, `formatAgo`, `freshnessLevel` names match across tasks.
- Out of scope (later phases): shell changes, `DataList`, CSV, migrating existing pages off `formatCurrency`/`StatCard`.

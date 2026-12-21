# Web Phase 2: URL Filters and CSV Export (Ledgers, Vouchers) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native). Steps use checkbox syntax.

**Goal:** Ledgers and Vouchers keep their filters in the URL (back and refresh keep them) and their Export button downloads a CSV of exactly the rows on screen.

**Architecture:** Two small pure helpers (`mergeParams`, `toCsv`) with unit tests; one client hook `useUrlState` over `useSearchParams`/`router.replace`; the two pages swap `useState` for it and wire Export. The lists still load whole (cap 1000) and filter in the browser, as today.

**Tech Stack:** Next.js 16 app router client hooks, vitest.

**Spec:** `docs/web-design-plan.md` §4 gap 4 and 8, §7.3, §10 Phase 2.

## Global Constraints

- Read-only; export only downloads a file in the browser, no new route.
- No money sums in the browser: CSV carries the row values as given; no totals row.
- CSV must be safe in Excel: UTF-8 BOM, CRLF, quoting of `",\n`, and cells starting with `= + - @` are prefixed with `'` (formula injection).
- Tests are node-env: test pure helpers; components with `renderToStaticMarkup` only.

## Review Focus

- Text containing commas, quotes, newlines, and non-ASCII (₹, Hindi names) stays in one cell, intact.
- A party named `=HYPERLINK(...)` or `-2+3` cannot run as a formula.
- Empty filtered list exports a header-only file and says so (button disabled instead).
- A bad URL value (`?type=zzz`) falls back to "all", never a blank page.
- Typing in search updates the URL without adding a history entry per keystroke (`replace`).

## Rulings (up front)

- **Deferred to Phase 2b:** the shared `DataList` component, server-side paging/CSV and a totals row per currency. They need agent query changes and a rewrite of two 500-line pages; the lists today are capped at 1000 rows and carry amounts as numbers, so CSV amounts are written with `toFixed(2)` and the export notes the cap.

---

### Task 1: `mergeParams` and `useUrlState`

**Files:** Create `web/src/lib/url-state.ts`, `web/src/hooks/use-url-state.ts`; Test `web/test/url-state.test.ts`

**Interfaces:**
- Produces: `mergeParams(current: string, patch: Record<string, string | null>): string` — returns a query string without `?`; `null` or `""` removes the key; other keys kept in order. `pickOne<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T`. Hook `useUrlState(key: string): [string, (v: string | null) => void]` — reads `useSearchParams`, writes with `router.replace(pathname + "?" + merged, { scroll: false })`.

- [ ] **Step 1: Failing tests:** `mergeParams("a=1&b=2", {b:null})` → `"a=1"`; `mergeParams("", {q:"x y"})` → `"q=x+y"`; `mergeParams("q=a", {q:""})` → `""`; `pickOne("zzz", ["all","sales"] as const, "all")` → `"all"`; `pickOne("sales", …)` → `"sales"`; `pickOne(null, …)` → `"all"`.
- [ ] **Step 2:** `cd web && npx vitest run test/url-state.test.ts` → FAIL. **Step 3:** implement with `URLSearchParams`; hook is thin. **Step 4:** PASS. **Step 5:** commit.

### Task 2: `toCsv` and `downloadCsv`

**Files:** Create `web/src/lib/csv.ts`; Test `web/test/csv.test.ts`

**Interfaces:**
- Produces: `toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string` (BOM + CRLF); `csvFileName(base: string, now?: Date): string` → `ledgers-2026-12-21.csv`; `downloadCsv(name: string, csv: string): void` (Blob + temporary `<a download>`; browser only, not unit-tested).

- [ ] **Step 1: Failing tests:** commas/quotes/newlines quoted and doubled (`He said "hi", ok` → `"He said ""hi"", ok"`); `₹` and Hindi kept; BOM first char `\uFEFF`; lines end `\r\n`; `=HYPERLINK("x")` → cell starts `'=`; `-2+3` → `'-2+3` but the number `-5` (type number) stays `-5`; `null` → empty; header-only for no rows; `csvFileName("ledgers", new Date("2026-12-21T00:00:00Z"))` → `ledgers-2026-12-21.csv`.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** PASS. **Step 5:** commit.

### Task 3: Vouchers page

**Files:** Modify `web/src/app/(app)/vouchers/page.tsx`

**Interfaces:** Consumes Tasks 1–2. URL keys: `type` (one of `all|sales|purchase|receipt|payment|journal`), `q`.

- [ ] **Step 1:** Replace `activeTab`/`searchQuery` `useState` with `useUrlState("type")` via `pickOne` and `useUrlState("q")`.
- [ ] **Step 2:** Wire the Export button: columns Voucher No, Date, Type, Party, Narration, Amount (`toFixed(2)`); rows = `filteredData`; disabled when empty; title notes "Exports the rows shown (up to 1000)".
- [ ] **Step 3:** `npx tsc --noEmit && npx vitest run` → clean/PASS. **Step 4:** commit.

### Task 4: Ledgers page

**Files:** Modify `web/src/app/(app)/ledgers/page.tsx`

- [ ] **Step 1:** `typeFilter` and `search` into URL keys `type` (`all|assets|liabilities|income|expenses` — read the real `TypeFilter` union) and `q`.
- [ ] **Step 2:** Export: columns Name, Group, GSTIN, City, Debit, Credit, Balance, Dr/Cr from `filtered`; disabled when empty.
- [ ] **Step 3:** `npx tsc --noEmit && npx vitest run && npx next build` → clean. **Step 4:** commit.

### Task 5: Real run and wrap-up

- [ ] **Step 1:** Mock agent; open `/w/vouchers?type=sales&q=a`, reload keeps filter, back button works; click Export, read the downloaded file (row count equals the screen's count, header present). Same for ledgers.
- [ ] **Step 2:** Update `MEMORY.md`, `WORKFLOW.md`, plan §10 Phase 2 row (PARTLY DONE; DataList/server-side deferred to 2b). Commit and push.

## Self-review

Spec coverage: URL-held filters, CSV matches screen (Tasks 1–5); `DataList`, server CSV, totals deferred by ruling. Review Focus: quoting/injection (Task 2 tests), empty export (Tasks 3–4 disabled), bad URL (Task 1 `pickOne`), replace not push (hook uses `router.replace`).

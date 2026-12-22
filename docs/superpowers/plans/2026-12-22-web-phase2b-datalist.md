# Web Phase 2b: Shared DataList, Server Paging, Totals, Full CSV Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native). Steps use checkbox syntax.

**Goal:** Ledgers and Vouchers (then Customers, Suppliers, Stock, Purchase orders) use one `DataList` that pages, searches and sorts on the agent, shows server totals per currency, and exports every matching row as CSV.

**Architecture:** The agent `list` query already takes `page`, `pageSize`, `q`, `sort`, `dir` and returns `total`, `totals[]` per currency, `sortable[]`. Add one web route per list that passes these through (no `listAll`). One `DataList` component owns the table shell, pager, sort headers, totals row and states. CSV export loops pages on the server in one route (`?format=csv`) so it is not capped at 1000.

**Tech Stack:** Next.js 16 client components, existing `useUrlState`, `toCsv`, vitest (`renderToStaticMarkup`).

**Spec:** `docs/web-design-plan.md` §2 rule 5 (fast for 100k rows), §7.3, §10 Phase 2; deferred items in `2026-12-21-web-phase2-url-filters-csv.md`.

## Global Constraints

- Read-only. Money stays decimal strings; totals come only from the agent, never summed in the browser.
- Currencies are never added: one totals entry per currency.
- URL holds `q`, `type`, `sort`, `dir`, `page`; bad values fall back to defaults.
- Skeleton within 200 ms, no layout jump when a page loads (fixed row height).
- CSV: BOM, CRLF, formula guard (existing `toCsv`); amounts are raw decimal strings.
- Keep old routes/hooks that other pages import until grep shows none.

## Review Focus

- Page past the end (`?page=999`) shows the last page or "no rows", never blank.
- Search term with `%`, `_`, quotes matches literally.
- Search while on page 3 resets to page 1.
- CSV row count equals the "N matching" count, including above 1000 rows.
- Two currencies in one list show two totals, never one number.
- Sort key not in `sortable` is ignored.

---

### Task 1: URL state for paging and sort

**Files:** Modify `web/src/lib/url-state.ts`; Test `web/test/url-state.test.ts`

**Interfaces:**
- Produces: `parseListState(sp: URLSearchParams, o: { sortable: readonly string[]; defaultSort: string; pageSizes?: readonly number[] }): { q: string; sort: string; dir: "asc"|"desc"; page: number; pageSize: number }`. Page is integer >= 0 (0-based in state, `page=1` in URL is first). Unknown sort -> default.

- [ ] Test: defaults, `?page=abc` -> 0, `?sort=zzz` -> default, `?dir=up` -> asc.
- [ ] Run, see red. Implement. Run, see green. Commit.

### Task 2: Generic list route with paging and CSV

**Files:** Create `web/src/app/api/data/list/[kind]/route.ts`; Create `web/src/lib/local/list-route.ts`; Test `web/test/list-route.test.ts`

**Interfaces:**
- Consumes: `agentCall("list", {...})`, `scopeOf`, `guard`.
- Produces: `GET /api/data/list/<kind>?company&q&sort&dir&page&pageSize&type` -> `{ rows, total, page, pageSize, totals, sortable }` (rows adapted by a per-kind adapter table). `&format=csv` -> `text/csv` of all matching rows, looping pages of 500, hard stop at 1,000,000 rows with a last line saying so. Only kinds in an allow-list (`vouchers, ledgers, customers, suppliers, stock-items, purchase-orders`).

- [ ] Test (adapter + allow-list + page loop with a fake `agentCall`): unknown kind -> 404; CSV loop stops when rows < pageSize; row count equals `total`.
- [ ] Red, implement, green, commit.

### Task 3: `DataList` component

**Files:** Create `web/src/components/data-list.tsx`, `web/src/hooks/use-list.ts`; Test `web/test/data-list.test.tsx`

**Interfaces:**
- Produces: `DataList<Row>({ kind, columns: Column<Row>[], filters?: ReactNode, rowHref?: (r: Row) => string, exportName: string })`; `Column<Row> = { key: string; header: string; sortable?: boolean; align?: "right"; cell: (r: Row) => ReactNode }`. Renders: header with sort buttons (`aria-sort`), body, `StateBlock` for loading/empty/error, pager ("1-50 of 12,430"), totals row per currency (`Money`), Export CSV link to `?format=csv` with the same params.
- Consumes: `useUrlState`, `parseListState`, `Money`, `StateBlock`.

- [ ] Test: renders N rows, shows totals for two currencies as two entries, empty state, `aria-sort` on active column.
- [ ] Red, implement, green, commit.

### Task 4: Move Ledgers and Vouchers onto DataList

**Files:** Modify `web/src/app/(app)/ledgers/page.tsx`, `vouchers/page.tsx` (shrink to columns + filter chips)

- [ ] Keep the `type` filter chips and the Phase 2 URL keys. Remove the browser filter/sort code and the in-page CSV.
- [ ] Run web vitest, tsc, build. Mock agent check (own ports 47650/47651/3000): search, sort, page, export; CSV rows == "matching" count.
- [ ] Commit.

### Task 5: Move Customers, Suppliers, Stock, Purchase orders

**Files:** Modify `parties-view.tsx`, stock and purchase-orders pages (after Phase 5b is merged)

- [ ] Same swap. Delete `listAll` users that are now unused (grep first).
- [ ] Verify as in Task 4. Commit.

### Task 6: Speed check with 100k vouchers

**Files:** Create `agent/scripts/seed-big.ts` (dev only, invented data)

- [ ] Seed 100k vouchers into the mock store. Time first page, search, last page. Pass: each under 300 ms on the agent. If not, add the missing index in the query layer with a test.
- [ ] Commit. Note numbers in `docs/superpowers/notes/phase-2b.md`.

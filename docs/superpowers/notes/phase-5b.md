# Phase 5b notes: Stock items and Purchase orders

## Built
- Pages: `stock`, `stock-item/[id]`, `purchase-orders`, new `purchase-order/[id]` (all read-only, no write controls).
- Data only from the agent query layer (`list` kinds `stock-items`, `purchase-orders`; `detail` kinds `stock-item`, `purchase-order`).
  - New routes: `/api/data/stock-items`, `/api/data/purchase-order-rows`, `/api/data/purchase-order/[id]`; `/api/data/stock-item/[id]` now returns the adapted detail.
  - Adapters: `web/src/lib/local/stock-adapt.ts`, `po-adapt.ts` (decimal strings kept exact; filter and sort helpers are pure).
  - Hooks in a new file `web/src/hooks/use-stock-po.ts` (so `use-tally-data.ts` is untouched). They throw on HTTP errors, so pages show `StateBlock kind="error"`; 404 on detail = "not found" state.
  - Views: `components/{stock-view,stock-item-detail,purchase-orders-view,purchase-order-detail}.tsx`.
  - Helpers: `lib/decimal.ts` (`isZeroDecimal`, `compareDecimal`, `unsigned`; exact, BigInt based), `lib/format/quantity.ts` (`formatQty`: Indian grouping, trailing zeros trimmed, max 4 decimals).
- URL state: `q`, `sort` (stock: name|group|value|balance; PO: date|due|amount|number), `status` (PO: all|pending|billed|cancelled). Invalid values fall back to the default. Pages are wrapped in `Suspense`.
- CSV export of the rows shown (stock: item, company, group, category, HSN, unit, currency, quantity, rate, value; PO: number, company, party, dates, items, status, currency, amount, narration).
- Topbar breadcrumb labels added for `/stock-item`, `/purchase-orders`, `/purchase-order`.

## Rulings
- **D64 "not available yet":** an item whose closing quantity, rate and value are all zero is shown as "Not available yet" (list cells, detail KPIs and levels), never as 0. A real item with truly zero stock looks the same as unfilled until the Stock Summary path exists. A banner appears on the list when every item is unfilled.
- **PO status** is derived from real fields only: Cancelled > Optional > Fully billed (billed > 0 and pending <= 0) > Part billed > Not billed. In the list it uses the summed quantities from the agent; the detail judges per item (an over-billed item cannot hide a pending one).
- **No quantity sums on the PO list.** The agent sums quantities across items that can use different units, so the list shows item count and status, and quantities appear per item on the detail only.
- Stock movements: quantity and amount shown unsigned, direction column "In" when the entry is deemed positive, else "Out".
- The old Versions / Raw XML tabs of the stock item page are gone (those screens were dropped, D43).
- All data is scoped by the company switcher (as other pages). A stock item or PO opened by direct link uses scope "all".
- Cancelled POs are listed (with a Cancelled chip) instead of being hidden as before.

## Left in place (now unused by these pages; remove in Phase 6 after a grep)
`useStock`, `usePurchaseOrders` in `use-tally-data.ts`, routes `/api/data/stock` and `/api/data/purchase-orders` (the latter makes one detail call per order).

## Known gaps
- No list total row (page-level sums would be browser sums; the agent's `totals` are not wired yet, they cover all rows, not the search filter).
- Lists load whole (cap 5000) and filter in the browser, like Customers/Suppliers; no paging yet. PO party is plain text (no ledger id in the PO rows, so no link to the ledger).
- No "hasData" signal from the agent: the all-zero rule above is a heuristic.

## How to test
- `cd web && npx vitest run` (new: `decimal`, `stock-adapt`, `po-adapt`, `stock-po-views`), `npx tsc --noEmit`, `npx next build`.
- Mock: `cd agent && MOCK_PORT=47750 MOCK_CONTROL_PORT=47751 MOCK_NEXT_PORT=3750 npm run mock`, open `/open`. A1 Sample Contracts: stock unfilled ("Not available yet") and 6 purchase orders (part billed / not billed). B2 Sample Traders: 30 stock items with values and many movements. Direct URLs work: `/w/stock?q=steel&sort=value`, `/w/purchase-orders?status=pending&sort=amount`.

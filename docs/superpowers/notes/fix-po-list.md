# Purchase orders list: server-paged (fix)

- Agent `list` (kind `purchase-orders`) takes optional `poStatus`: `pending` | `billed` | `cancelled`. Anything else, or on another list kind, is a QueryInputError. `null` counts as absent.
  - pending = not cancelled, not optional, not fully billed (not billed or part billed). billed = not cancelled, not optional, billed qty <> 0 and ordered - billed <= 0. cancelled = `is_cancelled = 1`. Same rules as `web/src/lib/local/po-adapt.ts` `poStatus`.
  - Fixed SQL text per value; the count, rows and `totals` all use the filter. Cancelled totals read 0.00 (cancelled orders are never summed).
- Web: `/purchase-orders` is now a `DataList` page (columns Order, Party, Date, Due, Items, Status chip, Amount). `status` URL key -> `poStatus` via `statusFilter` in `list-route.ts` (unknown value filters nothing). CSV status column uses the chip wording.
- Removed: `/api/data/purchase-order-rows`, `usePurchaseOrderRows`, `filterPo`, `sortPo`, `PO_FILTERS`, `PO_SORTS`, `PO_ROW_CAP` + banner, `PoTable`, `purchase-orders-view.tsx`. `PoStatusChip` moved to `components/po-status-chip.tsx`.
- Fixture: `agent/test/query-fixture.ts` now has 5 orders (part billed, cancelled, not billed, fully billed, optional).
- Docs MEMORY/DECISIONS/WORKFLOW not touched (left to the coordinator).

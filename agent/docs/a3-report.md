# A3 report: dashboard UI in the renderer

Date: 2026-12-19. Decision: D56.

## Built (`agent/src/renderer/dashboard/`)
- `Dashboard.tsx`: layout, company switcher (All companies or one), nav, freshness banner, hash routing, 5 s sync-health poll (skipped while the window is hidden). List search/sort/page state is kept per list, so it survives a detail visit.
- `Overview.tsx`: KPI cards per currency group (sales, purchases, margin, receivable, payable, cash and bank, stock value), FY label, "By company" table. Never-synced company: "not synced yet", no zeros. No mixed-currency total.
- `ListPage.tsx`, `columns.tsx`: Ledgers, Vouchers, Stock items, Purchase orders: search, sortable headers, previous/next, range text, per-currency total.
- `DetailPage.tsx`: voucher (ledger legs, balance check, stock lines, GST), ledger and stock item (fields, recent vouchers, total count), purchase order (items with pending qty). Not found shows a message and a back link.
- `SyncPage.tsx`: per company status, entity checkpoints, row counts, recent errors.
- `format.ts`: `formatMoney` (BigInt, half-away rounding to 2 dp, Indian grouping, compact L/Cr, other currencies by code), `formatQty`, `formatDate`, `formatAgo`. `route.ts`, `bridge.ts` (read-only bridge type), `useQuery.ts`.
- `App.tsx`: after setup, shows the Dashboard; the old Home screen is the "Agent" page. Connect screen left for A4 (not trivially removable: `App`/tests still use it).
- No currency setting, no write channel, no HTTP in the renderer.

## Tests
Before 988, after **1048** (38 files): `ui-format` 13, `ui-route` 5, `ui-dashboard` 43 (fake preload bridge with typed fixtures, no DB mocks). Format and route tests were seen red (module missing) first. `npx tsc --noEmit` clean; `npm run build` (main + renderer) clean. No new dependencies (vitest, testing-library, jsdom were already there).

## Screenshots
Built renderer served locally in headless Chrome (playwright) with a fake `window.agent`, 1280x800, in `agent/docs/a3-screens/`: `overview-all.png`, `vouchers.png`, `voucher-detail.png`, `sync-health.png`.

## Not verified
- Never run in real Electron or on Windows; the screenshots use fake data, not a real store.
- Voucher-type and date-range filters (supported by the query layer) have no UI yet. Voucher legs show Debit/Credit from `is_deemed_positive`; ledger balance has no Dr/Cr label (sign unverified on live Tally).
- Polling interval and reload behaviour tested with short timers only.
- D56 must be copied to the other repos' `DECISIONS.md`.

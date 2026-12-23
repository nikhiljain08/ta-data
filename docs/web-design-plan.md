# TallySync website: design plan

Status: PROPOSED (D70). Nothing here is built yet. Read the "Context" section first; every later section depends on it.

## 1. Purpose and users

The website is what the owner sees of TallySync. It runs on the owner's own PC, served by the agent on `127.0.0.1:47650`, opened from the tray icon (D61, D62). It shows Tally data that was synced into an encrypted local database, and it controls the sync agent.

- **Primary user:** the business owner or accountant who runs one or several companies in TallyPrime on this PC. Not technical. Opens it to check money position, find a party or voucher, and confirm that data is fresh.
- **Secondary:** whoever installs it (first run, PIN, choosing companies) and whoever fixes problems (Tally off, sync failing).
- **One person, one PC.** No roles, no teams, no sharing (Phase B group roll-up is later and out of scope here).

## 2. Context the design must respect (decisions already made)

| Rule | Source | What it means for design |
|---|---|---|
| Data never leaves the PC; no cloud, no AI agent anywhere | D49, D50 | No "ask AI", no share links, no email export from a server, no telemetry screens. Exports are files saved locally. |
| Website is read-only on Tally; the agent only sends export requests | AGENTS.md Rule 0, D62 | No edit, create, delete or "post voucher" anywhere. Never imply the site can change Tally. |
| Served on 127.0.0.1, cookie from one-time link, optional PIN | D61, D69 | Sign-in is the PIN page or the tray link. Design a Lock action, a locked state and an expired-link state. |
| Optional remote access through a tunnel (Tailscale preferred), off by default; PIN required while on | D72 | Phone and tablet widths matter. A remote device cannot use the tray link, so the PIN page is its only way in. Design the remote PIN page, lockout, and a Settings card. Never imply the data is public. |
| Next.js app under `basePath /w`, original v1 UI kept | D66 | Keep shadcn-style components, Tailwind tokens, Geist fonts, framer-motion, recharts, command palette. Extend, do not restart. |
| Money and quantities are decimal strings, never floats; INR only; dates are `YYYYMMDD` | `query/types.ts` | Format in one shared helper (Indian grouping, lakh/crore option). Never add numbers in the browser; sums come from the query layer. |
| Companies in different currencies are never added together | `CurrencyGroup` | "All companies" shows one block per currency. |
| Tally exports a debit balance as negative; show ledger balances on the ledger's own side with Dr/Cr | D64 | Show "1,20,000.00 Dr", never a bare minus sign. |
| Tally can crash on balance fields, so balances come from Group Summary reports and stock values are not filled yet | D64 | Stock value is "not available yet" until it is built. Do not show a zero as if it were data (`hasData`). |
| Gentle sync: small slices, rests when Tally is slow, a first sync can take a long time | D65, D68 | Always show freshness and progress honestly. "Syncing" is a normal state, not an error. |
| Page stays usable with the sync running and with Tally closed | main loop in `controller.ts` | Reading never needs Tally. Only freshness depends on it. |
| CSP `default-src 'self'`, no external fonts, scripts, images or analytics at runtime | D61, proxy CSP | Self-host fonts and icons. No CDN. |

## 3. What data exists (the only things the site can show)

From `agent/src/main/query/types.ts` through the read-only query layer:

- `companies`: id, name, currency, books-from, last sync time, `hasData`.
- `kpis` per company and per currency: sales, purchases, margin, receivable, payable, cash and bank, stock value (financial-year based).
- `list` for ledgers, vouchers, stock items and purchase orders: search, sort, paging (default 50, max 200), voucher type filter, date range, page total per currency.
- `detail` for voucher (ledger entries, inventory entries, GST, debit/credit balance check), ledger and stock item (recent vouchers, voucher count) and purchase order (items).
- `sync-health`: status per company (`ok`, `stale`, `failing`, `never`), per-entity checkpoint and last run, recent errors, stored row counts.
- `group-sums`: ledger balances per group (own side), and `monthly`: sales and purchases per month.
- Agent control (not data): state, pause, resume, sync now, retry, company choice, PIN, backup, restore, update check.

Not available and not to be promised: raw XML, version history, units and voucher-type pages, anything from before the books start, anything Tally has not exported, live Tally values.

## 4. Current state (what exists in `web/src/app/(app)`)

Pages: Dashboard (740 lines), Analytics, Ledgers, Ledger detail, Vouchers, Voucher detail, Customers, Suppliers, Stock, Stock item detail, Purchase orders, Reports, Companies, Sync Center, Welcome (first-run wizard, outside the shell). Shared: sidebar with company switcher and status footer, topbar with search and sync chip, command palette, setup banner.

Known gaps to design for (observed, not guessed):

1. Pages were written for a cloud product and adapted. Some show fields the local store does not have, and empty states assume "no data" rather than "never synced" or "syncing".
2. No single place says how fresh the data is on every page. The topbar chip exists but is easy to miss.
3. Loading, empty, error, stale and "Tally off" states are inconsistent between pages.
4. Large lists page through route handlers; filters live in component state, not the URL, so back/refresh loses them.
5. Customers, Suppliers and Reports are derived views with unclear definitions (who counts as a customer? which report?).
6. No Lock/PIN state visible except the new Lock button; no clear "locked" and "link expired" pages in the app's style (the agent serves plain pages for those).
7. Stock value and stock-based pages have no "not available yet" state.
8. No print or export view; accountants will want CSV and printable statements.
9. Keyboard and screen-reader support is unverified. Mobile is unneeded (the site is local) but a narrow laptop window must work.

## 5. Principles

1. **Trust first.** Every number carries its company, period and freshness. If it may be wrong, say why in one line.
2. **Read-only, said once and shown always.** A small "read-only copy of Tally" cue near the company switcher; no buttons that look like they change Tally.
3. **Three states for every screen:** never synced, syncing, up to date (plus failing and stale). Design them together, not as afterthoughts.
4. **Plain words.** Say "Tally is not open" not "TallyUnreachable". Errors say what to do next.
5. **Fast for 100k rows.** Server-side paging, search and totals; no client-side sums; skeletons under 200 ms, no layout jump.
6. **Calm.** Dark and light, one accent, little motion (respect `prefers-reduced-motion`), dense tables with readable type.

## 6. Information architecture

```
Welcome (first run only, full screen)          /welcome
Locked / PIN / link expired                    served by agent, styled to match
App shell (company switcher, search, freshness chip, Lock)
  Overview
    Dashboard            KPIs, monthly sales vs purchases, cash and bank, receivable/payable ageing (if data allows), what needs attention
    Analytics            trends and breakdowns, same filters as Dashboard
  Finance
    Ledgers              list + ledger detail (statement, recent vouchers)
    Vouchers             list with type and date filters + voucher detail (entries, GST, balance check)
    Reports              fixed set: Trial balance by group, Day book, Sales register, Purchase register, Outstanding (decide in section 9)
  Parties
    Customers / Suppliers   ledgers under Sundry Debtors / Sundry Creditors, with balance and last voucher
  Inventory
    Stock items          list + detail (once stock values exist)
    Purchase orders      list + detail
  Platform
    Sync Center          agent control, per-company progress, health, activity, errors
    Companies            choose companies, last sync, row counts
    Settings             PIN, backup and restore, updates, about (new; today these are blocks on the Sync Center)
```

Global: command palette (search ledgers, vouchers, stock items, pages), keyboard shortcuts (`/` search, `g d` dashboard, `g l` ledgers, `g v` vouchers), breadcrumb, deep links that hold filters in the URL.

## 7. Screen specs (each needs: purpose, data, states, actions)

### 7.1 Welcome (exists; refine)
Steps: Welcome, PIN (skippable), Connect Tally, Companies, First sync, Done. State comes from the agent, so reload resumes. To add: estimated time for large companies, a "Tally is slow, this is normal" note during sync, and a Done screen that shows what was synced (counts).

### 7.2 Dashboard
- Header: company or "All companies" with a currency group per currency; period (financial year) and "Data as of {time}" with a status dot.
- KPI cards (7 from `kpis`): sales, purchases, margin, receivable, payable, cash and bank, stock value. Each opens its list. Stock value shows "Not available yet" until filled.
- Chart: monthly sales vs purchases (`monthly`). Table: top groups by balance (`group-sums`).
- "Needs attention": failing sync, stale data, unbalanced vouchers (from voucher `balance`), overdrawn bank.
- States: never synced (setup prompt), syncing (progress, partial numbers marked), stale (banner), Tally off (data still shown).

### 7.3 Lists (ledgers, vouchers, stock, purchase orders, customers, suppliers)
One shared list component: search, sort, filters in the URL, page size 50, sticky header, column chooser, density toggle, CSV export of the current filter (server-side), totals row per currency, empty states that explain the filter. Row click opens detail in a side sheet with a "open full page" link.

### 7.4 Details
- **Voucher:** header (number, type, date, party, narration), ledger entries (Dr/Cr columns), inventory lines, GST block, balance check badge, printable view.
- **Ledger:** group path, balance on own side with Dr/Cr, statement (recent vouchers with running balance if derivable, otherwise plain list), voucher count with "show all".
- **Stock item / Purchase order:** as the data allows; no invented fields.

### 7.5 Reports
Define a fixed, small list before designing (see open questions). Each report: parameters (company, period), table, totals, CSV and print. Reports must be computed by the query layer, not in the browser.

### 7.6 Sync Center
Top: agent card (state, Pause/Resume, Sync now with the disabled-while-running rule). Per-company progress bars with entity names. Health table (`sync-health`), activity log of requests sent to Tally (read-only proof), errors with plain advice. This is also where "Tally not open" lives, with the four-step instructions.

### 7.7 Settings
PIN (set, change, remove with current PIN), backup and restore (passphrase, warning that it cannot be recovered), updates (version, manual mode per D48), about (version, data folder path, port), Lock now.

### 7.8 Lock and sign-in
PIN page, "too many tries, wait N seconds", "link expired, use the tray icon", "signed out". Same look as the app; keep the agent's plain page as fallback when the app is not running.

## 8. Design system

- Keep: Tailwind tokens in `globals.css` (oklch; accent `--primary`), shadcn-style `ui/` components, Geist Sans/Mono (self-hosted), lucide icons, recharts, framer-motion.
- Add: `Money` (decimal string to formatted text, Dr/Cr, currency), `DateText` (`YYYYMMDD` to local format), `Freshness` (dot + relative time), `StateBlock` (never synced, syncing, stale, tally-off, error, empty), `DataList` (shared list), `KpiCard`, `PageHeader`, `ReadOnlyBadge`.
- Numbers: tabular figures, right-aligned, Indian digit grouping, negative shown as Dr/Cr or brackets, never red-only (colour plus text or icon).
- Accessibility: WCAG AA contrast in both themes, visible focus, full keyboard operation of tables and the palette, labelled form fields, live regions for sync progress.
- Motion: 120-200 ms, none when reduced motion is on.

## 9. Open questions (answer before building the screens that depend on them)

1. **Reports:** which exact reports does the owner need first? (Suggested: Trial balance, Day book, Sales register, Purchase register, Outstanding receivables and payables.)
2. **Customers and Suppliers:** define by ledger group (Sundry Debtors / Sundry Creditors) only, or also by usage? **ANSWERED (D73): by usage on vouchers.**
3. **Stock:** is stock value needed in the first release? It needs a Stock Summary report path (D64).
4. **Exports:** CSV only, or also Excel and PDF? Where do files go (downloads folder)?
5. **Several companies:** is "All companies" a first-class view, or just a switcher entry?
6. **Language and format:** English only; Indian digit grouping always, lakh/crore shorthand as an option?
7. **Theme:** follow Windows setting, with a manual override?

## 10. Build phases

Each phase ends with passing tests, a clean `tsc`, and a real run against the live agent with screenshots.

| Phase | Scope | Done when |
|---|---|---|
| 0a | DONE (D71): mock agent so the site runs without Windows (`web/MOCK.md`) |
| 0 | DONE (Dec 2026): design tokens and shared components (`Money`, `DateText`, `Freshness`, `StateBlock`, `PageHeader`, `KpiCard`, `ReadOnlyBadge`) with dev preview page `/w/dev/components` | Components render in both themes; unit tests for money and date formatting |
| 1 | PARTLY DONE (Dec 2026): web shell states (freshness chip, state banner, read-only cue; Lock already existed). DEFERRED: agent-served locked/expired pages, palette scope | A signed-out, never-synced, syncing, stale and Tally-off agent each show the right shell state |
| 2 | DONE (Dec 2026, 2 and 2b): URL-held filters, CSV export, shared `DataList`, server-side paging/CSV, totals row per currency | Back/refresh keeps filters; CSV matches the screen total |
| 3 | DONE (Dec 2026): voucher and ledger details (Dr/Cr entries, GST, inventory, balance check, ledger balances with Dr/Cr, recent vouchers, print). Not built: running-balance statement, "show all vouchers" link | Voucher detail debit equals credit for a balanced voucher; unbalanced is flagged |
| 4 | DONE (Dec 2026): Dashboard (per-currency KPI blocks from the agent, needs-attention, monthly chart, top parties, never-synced and no-stock states) and Analytics worked out in the agent (D75) | KPIs equal the query layer's numbers; empty/never/syncing states exist |
| 5 | DONE (Dec 2026, 5a and 5b): Customers and Suppliers by usage (D73), Stock and Purchase orders with detail pages (D78) | Each opens from search and the palette |
| 6 | DONE (Dec 2026): seven reports (D74, D75). Owner still has to compare one real company with Tally | Totals match Tally on a known company |
| 7 | DONE (Dec 2026): Sync Center and Settings split; Welcome refinements | A new user finishes setup with no instructions |
| 8 | DONE (Dec 2026, see notes/phase-8.md): Accessibility, narrow window, empty-and-error pass, performance with a 100k-voucher store | Keyboard-only run-through; list pages stay responsive |
| 9 | DONE (Dec 2026, D79): Dashboard, Analytics, Reports, Settings and Sync Center redesigned; Company column hidden for one company | A first-time user can say what each page is for |

## 11. Testing and acceptance

- Unit: money and date helpers, query-to-view adapters.
- Component: every state of `StateBlock`, `DataList` with empty, error and 10k rows.
- End to end on the live agent (localhost only, `TALLYSYNC_DEV=1`): first run, PIN lock and unlock, Tally closed and reopened, sync in progress, large list scroll.
- Known-company check: the Dashboard KPIs and one register equal the numbers shown in Tally for "Abc Company".
- Security regressions: no external requests (check the network panel), CSP unchanged, no new write route.

## 12. Files this will touch

`web/src/app/(app)/*`, `web/src/components/*` (new shared components in `web/src/components/ui/`), `web/src/app/globals.css`, `web/src/lib/local/*` (adapters), `agent/src/main/query/*` only if a new read query is required (report totals, ageing), `agent/src/main/web/server.ts` for locked and expired pages. Update `MEMORY.md`, `DECISIONS.md`, `WORKFLOW.md` with every phase.

### 7.9 Remote access (D72)
- Built (D88, which wins where it differs): the PIN page is the agent's own sign-in page at the `.ts.net` address, not `/w/unlock`; the PIN needs at least 6 digits.
- **Remote PIN page** (`/w/unlock` served in the app's style): company-neutral (no company name or numbers before sign-in), PC name, 4 to 8 digit PIN field with a numeric keypad on phones, "Unlock" button, states: ready, wrong PIN (tries left), too many tries (wait N seconds, live countdown), remote access turned off on the PC, PIN not set on the PC. Works at 320 px wide.
- **Settings card "Remote access":** switch (off by default), method (Tailscale, Cloudflare Tunnel, ngrok) with a one-line risk note each, allowed host name field, PIN required notice, "Sign out all devices", list of signed-in devices (name, last seen).
- **In the app while remote:** a small "Signed in from another device" cue in the sidebar footer and a Lock button that works on every device.


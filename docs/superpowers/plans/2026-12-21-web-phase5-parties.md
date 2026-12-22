# Web Phase 5a: Customers and Suppliers by usage Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans (Native).

**Goal:** Customers = parties on live Sales vouchers; Suppliers = parties on live Purchase vouchers (owner's choice, open question 9.2 = B). Pages list them with balance, billed total, voucher count, last voucher, search in the URL, CSV, and links to the ledger.

**Architecture:** Agent: two new read-only list kinds `customers`/`suppliers` in `agent/src/main/query/lists.ts` (done and tested, see commit "agent: customers and suppliers lists by usage"). Web: one route `/api/data/parties?kind=` over `listAll`, one hook `useParties`, one `PartiesView` component used by both pages. Old `customers`/`suppliers` routes and hooks stay (Reports still uses them) until Phase 6.

**Spec:** `docs/web-design-plan.md` §9.2, §10 Phase 5. **Decision:** D73.

## Global Constraints

- Money as decimal strings; different currencies shown per row with their currency, never summed.
- Read-only. A party is shown once per company. Customers and suppliers may overlap; so be it.
- Totals here are by usage, so they do NOT have to tie to the Dashboard Receivable/Payable (those use ledger groups). Say so on the page.

## Review Focus

- Party with no ledger row: listed, balance "—", no link.
- Cancelled/optional vouchers, orders, returns do not count.
- Search text with `%` or quotes does not break the page.

### Task 1: Web route, hook, view
**Files:** Create `web/src/app/api/data/parties/route.ts`, `web/src/components/parties-view.tsx`, `web/src/lib/local/party-adapt.ts`; Modify `web/src/hooks/use-tally-data.ts`, `web/src/app/(app)/customers/page.tsx`, `web/src/app/(app)/suppliers/page.tsx`; Test `web/test/party-adapt.test.ts`, `web/test/parties-view.test.tsx`
**Interfaces:** `adaptParty(r: AgentRow): PartyRow` with `{ id: number | null; name; company: string; currency; state; gstin; balance: string | null; billed: string; voucherCount: number; lastDate: string }`; `<PartiesView kind="customers"|"suppliers" />`.
- [ ] Failing tests for the adapter (no ledger → `id: null`, `balance: null`; strings kept exact) and a static render of the table row (`Money` drcr balance, `DateText`, link only when `id`). → FAIL → implement → PASS → commit.
- [ ] Pages: URL `q`, sort by name/billed/balance (client side on the loaded rows), CSV, note line about definition, `StateBlock` for empty/never.
- [ ] `tsc`, `vitest`, `next build`; mock agent screenshot; docs (`DECISIONS.md` D73, MEMORY, WORKFLOW, plan §10); commit and push.

## Not in this plan
Stock and Purchase orders pages (5b): checked next.

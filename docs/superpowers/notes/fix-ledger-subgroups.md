# Fix: ledger type chips include custom sub-groups

- Problem: the Ledgers type chips (Assets/Liabilities/Income/Expenses) send Tally primary groups as `parents`; the agent compared only a ledger's direct group, so a ledger under a custom sub-group vanished from the chip, its count and its CSV.
- Fix: `agent/src/main/query/lists.ts` expands each given group to all descendants with a recursive CTE over `ledger_groups(company_id, name, parent)`, per company. The match is `(x.company_id, x.parent) IN (WITH RECURSIVE tree ...)`.
- SQL text is fixed; group names are bound params (`@pa0..`). PARENTS_MAX (20) and validation are unchanged. Read-only.
- The recursion uses UNION (not UNION ALL), so a cycle in bad group data ends.
- A ledger directly in a given group still matches (the seeds are the given groups).
- Web: removed the stale comment in `list-route.ts` and the "shows under All only" note on the Ledgers page.
- Tests: `agent/test/query-lists.test.ts` "parents expand to sub-groups" (one level, two levels, cross-company, no leak across companies, cycle).

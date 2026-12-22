# Phase 2b: server-paged lists

- `web/src/components/data-list.tsx` is the one list: paging, sort, search, totals per currency, CSV, empty/error/loading states. Page, sort and filters live in the URL.
- The agent does the work (`agent/src/main/query/lists.ts`): row ids are picked first, columns are read for the page only. Migration 4 adds the index the totals use.
- CSV is written page by page from the same query as the screen. Over the size limit it answers 413 and says to narrow the list; it never cuts rows silently.
- Limit: if a sync writes during an export, rows can move between pages.
- Speed on 100,000 vouchers: worst list 199 ms (limit 300). Check with `cd agent && npm run mock:big`.

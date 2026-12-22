# Excel to Tally

Creates ledgers and Sales, Purchase, Payment, Receipt vouchers in TallyPrime from one Excel file (D79, D80).

**Not yet tried on a real TallyPrime. Use a dummy company only until `docs/trial.md` passes.**

Needs Node 22 and TallyPrime open with its HTTP server on port 9000.

```
cd importer
npm ci
npm start
```
Open http://127.0.0.1:47660. Download the sample or the blank template from the page.

- Back up the Tally company first. The tool cannot change or delete entries.
- What was sent is logged in `data/run.jsonl`. Do not delete it: it stops double entries.
- Tests: `npm test`, `npm run typecheck`.

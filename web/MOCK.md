# Running the website with the mock agent (no Windows, no Tally, no real data)

The website needs an agent to talk to. `agent/scripts/mock-agent.ts` is a stand-in: it runs the REAL front door (cookie, PIN page, `/w` proxy) and the REAL read-only query layer over invented books, and fakes only the agent's own state.

```
cd agent && npm install && cd ../web && npm install   # once
cd ../agent && npm run mock
```

Then open **http://127.0.0.1:47651/open** (a fresh sign-in link; it redirects to the site at `http://127.0.0.1:47650/w/`). `next dev` is started for you with hot reload.

Ports can be changed with `MOCK_PORT`, `MOCK_CONTROL_PORT`, `MOCK_NEXT_PORT`.

`MOCK_PROD=1` serves a finished build (`npm run build` in `web/` first) instead of the dev server. Check accessibility with `node web/scripts/a11y-audit.mjs`.

## Switching the agent's state (the design needs every one of these)

| URL on port 47651 | What the site sees |
|---|---|
| `/scenario/ok` | idle, up to date |
| `/scenario/never` or `/scenario/choose` | no company chosen yet: the guided setup at `/w/welcome` |
| `/scenario/syncing` | first sync running, progress bar moves, ends as `ok` |
| `/scenario/tally-off` | Tally not reachable (amber bar, last data still shown) |
| `/scenario/tally-busy`, `/scenario/paused` | Tally busy, agent paused |
| `/pin/set` (PIN `1234`) and `/pin/clear` | PIN set or not: Lock button, PIN page, "set a PIN" bar |

## The sample books

Five invented companies, all marked "(mock)". Nothing comes from a real company: names, GSTINs, amounts and dates are made up by a seeded generator.

| Company | Shows |
|---|---|
| A1 Sample Contracts | works contractor: running bills, retention, TDS, sub-contractors, site godowns; stock value not filled (as in the real agent, D64); one deliberately unbalanced voucher, one cancelled, one optional |
| B2 Sample Traders | many parties and 30 stock items, inventory and GST on vouchers, stock values filled |
| C3 Sample Services | small, invoices and receipts only; data is 2 days old (stale) |
| D4 Sample Exports | USD company (never added to INR totals); its last sync failed |
| E5 New Company | selected but never synced |

**Size.** The books are saved in the repo in two sizes (the same batches the real sync hands the store, one file per company):
- `agent/mock-data/data/full/*.json.gz` (default, 1.5 MB): about **50,000 records** in A1 Sample Contracts (49,484 vouchers, 172 ledgers). Loads in about 3 s.
- `agent/mock-data/data/lite/*.json` (2 MB, readable): about 600 vouchers. Use `MOCK_SIZE=lite npm run mock`.

The files are fixed, so every start (and every machine) gets identical books. To change the data, edit the generator in `agent/mock-data/index.ts` (volume: `FULL_MULT`) and run `npm run mock:data`, which rewrites both folders with dates anchored to the day you run it. If a folder is missing, the same books are generated from the fixed seed. CSV is not used: vouchers carry nested lines (ledger entries, inventory, GST) that a flat CSV cannot hold.

## What the mock cannot test

The tray icon, the one-time link against the real agent, real Tally behaviour (slow, busy, closed) and the encrypted key storage. Check those on a Windows PC with the real agent.

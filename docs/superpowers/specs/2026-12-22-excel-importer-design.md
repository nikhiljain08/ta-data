# Excel to Tally importer: design

> **Changed (D83):** not a separate app any more. It is the portal's Import page, served by the agent from `agent/src/import/`. Where this file says `importer/`, port 47660 or its own server and token, D83 wins. The import rules below still hold.

Date: 2026-12-22. Status: for owner review. Allowed by D81 (Rule 0 exception).

## Intent
The owner has ledgers and vouchers in Excel and wants them in TallyPrime without typing each one.

## Goals
- Create ledgers and Sales, Purchase, Payment, Receipt vouchers from one Excel file.
- Show every problem before anything is sent.
- Never add the same row twice.
- Say clearly, per row: created, skipped, failed or unknown.

## Non-goals (v1)
Alter or delete. Stock items. Bill references (payments show as "On Account"). Cost centres. Bank details. GST return details beyond tax ledger lines. PDF or photo input. AI. Scheduled imports. Installer.

## Anti-goals
A duplicate or half-checked entry in the books. Any change to the sync agent, `guard.ts` or the website.

## Approaches
| | Way | Trade-off |
|---|---|---|
| A (picked: owner asked for screens) | Own local web page served by `importer/` | Easy to use. Needs HTTP security. |
| B | Command line | Less code. Hard for a non-developer. |
| C | Screens inside the existing website | One place. Rejected: that website is read-only (Rule 0). |

Language: TypeScript, in `importer/` (same as the current agent). Separate package, separate process.

## Shape
`Browser -> importer on 127.0.0.1:47660 -> Tally on 127.0.0.1:9000`
Run with `npm start`. No database; the run log is a JSON-lines file.

## Excel file
Sheet `Ledgers` (* = required): Name*, Group*, Opening Balance, Dr/Cr, GSTIN, GST Type, Address, State. GST Type (Regular, Composition, Unregistered) is required when GSTIN is filled; there is no default.
Sheet `Vouchers`, one row per ledger line: Ref*, Date*, Type*, Number, Ledger*, Debit, Credit, Narration.
Rows with the same Ref are one voucher. Ref only groups rows inside one file. For Purchase, Number is the supplier's invoice number (sent as Tally's Reference). Date, Type, Number and Narration come from the first row of the Ref; later rows must be blank or equal.
Either sheet may be empty. Max 5 MB, 500 ledgers, 2000 voucher lines.
Party: for Sales the single debit line, for Purchase the single credit line. More than one is an error in v1.

## Sample and template
The first screen has two downloads. **Template:** headers only. **Sample:** the same file filled with example rows that pass the checks on a new company: a few ledgers (names start with "Sample "), and one voucher each of Sales, Purchase, Receipt, Payment. Only the page offers them.

## Checks (all before sending)
- Required cells; real date; Type is one of the four.
- Exactly one of Debit or Credit per line, above 0, at most 2 decimals. At least 2 lines. Debit total = Credit total.
- Group exists in Tally. Every voucher ledger exists in Tally or in the Ledgers sheet.
- Names compare trimmed and case-blind, against ledger names and aliases.
- Ledger already in Tally: skipped, not an error (Tally would alter it on "Create").
- Duplicate voucher (skipped), either:
  - **Run log:** same company, Type, date, Number, and ledger lines with amounts. Two identical vouchers in one file are two vouchers (counted 1st, 2nd).
  - **Tally:** same Type + Number in the same financial year (April to March), only for voucher types numbered manually. For Purchase: same Reference + party in that year.
- A skipped voucher has a "Send anyway" tick (for example, it was deleted in Tally). It is off by default.
- Same Type + date + party + total already in Tally, but not a duplicate by the rules above: shown as a warning, still sent.
- The same Number twice in one file (Sales, Receipt, Payment per financial year; Purchase per supplier) is an error, except for automatic types. Identical vouchers without a Number stay two vouchers.
- An alias is the same ledger. Excel error cells, unsaved formulas and dates outside the Date column are errors.
- Any error blocks the whole file. Fix and upload again.

## Sending
- User types the company name to confirm.
- Just before sending, read ledgers and vouchers from Tally again and check again. If the result differs from the preview, send nothing.
- Ledgers first, then vouchers, one record per request, never in parallel. One run at a time.
- A failed ledger skips the vouchers that use it.
- `failed` only when a complete reply proves nothing was created or changed; any unclear reply is `unknown` and stops the run.
- Created only if Tally replies CREATED=1, ERRORS=0, EXCEPTIONS=0, no LINEERROR.
- Timeout or lost reply: mark `unknown`, stop the run, never resend. The log entry is written as `sending` before each request, so a crash also leaves `unknown`. An `unknown` voucher blocks re-send until the user marks it "it is in Tally" or "it is not".
- Stop button: finishes the current record, sends no more.

## Screens
See `2026-12-22-excel-importer-screens.html` (source in `...-screens-src/`). Built with shadcn (`base-nova`, same as `web/`), the website's colour tokens, Geist and lucide, so it looks like the website: 1 Choose file, 2 Check, 3 Confirm, 4 Sending, 5 Result. UI rules:
- Steps in a sidebar like the website's menu; main action in the page header or at the end of the form.
- Confirm shows total debit = total credit, filters (All, New, Please look, Skipped), and each voucher opens to its Dr/Cr lines.
- Errors name the Excel cell and how to fix it.
- Send stays disabled until the company name is typed.
- Keyboard use, visible focus, light and dark, works at 390 px width.

## Security
Bind 127.0.0.1 only. Reject any other Host header (DNS rebinding). Every POST needs a random per-start token that is inside the page. No CORS headers. Tally host is loopback only.

## Notes and limits
- If a voucher type numbers automatically, Tally ignores the Number, so the "same Number" check is off for it; the run log and the warning still work.
- Correcting an amount and uploading again makes a new voucher. The importer cannot alter the old one.
- The import XML and reply shape are from Tally's XML interface as known, NOT yet verified on TallyPrime 7. A trial on a dummy company must pass before use on real books.
- Tally Educational mode accepts only day 1, 2 or 31.
- Back up the Tally company before importing.

# Excel to Tally Importer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Create ledgers and vouchers in TallyPrime from one Excel file, with check, preview and confirm.

**Architecture:** A separate Node package `importer/` serves one local web page. Pure functions turn rows into a plan of records; a sender posts them to Tally one at a time and writes a JSON-lines run log.

**Tech Stack:** Node 22, TypeScript strict (ESM), vitest, exceljs, saxes, `node:http`; the page is React + Vite + Tailwind 4 + shadcn (`base-nova`), built to one HTML file; esbuild for `npm start`.

**Spec:** `docs/superpowers/specs/2026-12-22-excel-importer-design.md` (screens: `...-screens.html`)

## Global Constraints
- Only `importer/` is changed (plus the docs files). No edit in `agent/`, `app/`, `web/`; no import from them.
- `TALLYREQUEST` is `Export` or `Import`; import XML uses `ACTION="Create"` only.
- Page on `127.0.0.1:47660`; Tally on loopback port `9000`; requests never in parallel.
- Max file 5 MB, 500 ledgers, 2000 voucher lines. Money is integer paise, never float maths.
- Tests run against a fake Tally server on a random port. Real Tally: dummy company only.
- Each task: `npm test` and `npm run typecheck` pass, then commit.

## Review Focus
- Excel stores a date as date, serial number or text `01-12-2026`: all read as day-month-year (Task 2).
- Amount typed as `1,180.00` or a float like `0.1+0.2`: exact paise, or a row error (Task 2).
- Ledger name differing only in case or spaces from one in Tally: skipped, never sent (Task 3).
- Two clicks or two tabs press Send: one run, second gets 409 (Task 7).
- Company closed or switched between preview and send: nothing sent (Task 6).

## Shared types (`importer/src/types.ts`, created in Task 1)
```ts
export type VType = "Sales" | "Purchase" | "Payment" | "Receipt";
export type GstType = "Regular" | "Composition" | "Unregistered";
export interface Ledger { row: number; name: string; group: string; openingPaise: number; gstin?: string; gstType?: GstType; address?: string; state?: string } // debit opening < 0
export interface Line { row: number; ledger: string; paise: number; debit: boolean } // paise > 0
export interface Voucher { row: number; ref: string; date: string /* YYYYMMDD */; type: VType; number?: string; narration?: string; lines: Line[] }
export interface RowError { sheet: "Ledgers" | "Vouchers"; row: number; column: string; message: string }
export interface TallyVoucher { date: string; type: string; number: string; reference: string; party: string; paise: number }
export interface TallyState { company: string; groups: string[]; ledgerNames: string[] /* with aliases */; voucherTypes: { name: string; automatic: boolean }[]; vouchers: TallyVoucher[] }
export interface Item { key: string; kind: "ledger" | "voucher"; record: Ledger | Voucher; status: "new" | "warn" | "skip"; reason?: string }
export interface Plan { errors: RowError[]; items: Item[] }
export type Outcome = "created" | "skipped" | "failed" | "unknown" | "not-sent";
export interface Result { item: Item; outcome: Outcome; reason?: string }
export interface Tally {
  post(xml: string): Promise<string>; // throws TallyNoReply on timeout or broken connection, TallyOff if not connected
}
```

---

### Task 1: Package, money, dates, XML escape
**Files:** Create `importer/{package.json,tsconfig.json,vitest.config.ts}`, `importer/src/{types.ts,values.ts}`; Test `importer/test/values.test.ts`
**Produces:** `toPaise(v: unknown): number | null`, `toDate(v: unknown): string | null`, `money(paise: number): string` (`-1180.00`), `escapeXml(s: string): string`, `norm(name: string): string` (trim, collapse spaces, lower case)

- [ ] Write the failing test
```ts
expect(toPaise("1,180.00")).toBe(118000); expect(toPaise(0.1 + 0.2)).toBe(30);
expect(toPaise("1.005")).toBeNull(); expect(toPaise("abc")).toBeNull();
expect(toDate("01-12-2026")).toBe("20261201"); expect(toDate(new Date(Date.UTC(2026, 11, 1)))).toBe("20261201");
expect(toDate(46357)).toBe("20261201"); expect(toDate("31-02-2026")).toBeNull();
expect(money(-118000)).toBe("-1180.00"); expect(norm("  ABC   Traders ")).toBe("abc traders");
expect(escapeXml(`A&B <"'>`)).toBe("A&amp;B &lt;&quot;&apos;&gt;");
```
- [ ] Run `npm test`: FAIL. Implement. Run: PASS. (Float input within 1e-7 of 2 decimals is accepted.) Commit.

### Task 2: Excel read and template
**Files:** Create `importer/src/excel.ts`; Test `importer/test/excel.test.ts` (builds workbooks with exceljs)
**Consumes:** Task 1. **Produces:** `readWorkbook(buf: Buffer): Promise<{ ledgers: Ledger[]; vouchers: Voucher[]; errors: RowError[] }>`, `templateWorkbook(): Promise<Buffer>`, `sampleWorkbook(): Promise<Buffer>` (dated today), `resultWorkbook(results: Result[]): Promise<Buffer>`

- [ ] Tests: `groups rows with same Ref into one voucher`; `later row with other date is an error on that row`; `date cell, serial and dd-mm-yyyy give 20261201`; `GSTIN without GST Type errors in column "GST Type"`; `both Debit and Credit errors`; `opening balance 5000 Dr gives openingPaise -500000`; `501 ledgers is one error`; `template round-trips with no errors and no records`; `sample reads with no errors, has one voucher of each Type, every new ledger name starts with "Sample ", and buildPlan on a new company's groups and ledger `Cash` gives no errors` (add this last assertion in Task 3).
- [ ] Run: FAIL. Implement (headers matched by name, blank rows skipped). Run: PASS. Commit.

### Task 3: Checks and plan
**Files:** Create `importer/src/plan.ts`; Test `importer/test/plan.test.ts`
**Consumes:** types, `norm`. **Produces:** `voucherKey(company: string, v: Voucher, nth: number): string`, `ledgerKey(company: string, l: Ledger): string`, `partyOf(v: Voucher): string` (Sales: single debit line; Purchase: single credit line; Receipt: single credit line; Payment: single debit line; else `""`), `buildPlan(input: { ledgers: Ledger[]; vouchers: Voucher[]; errors: RowError[] }, state: TallyState, done: Set<string>, sendAnyway: Set<string>): Plan`

- [ ] Tests, one per spec check: unbalanced (message contains `1,180.00` and `1,090.00`); fewer than 2 lines; unknown group; unknown ledger; two debit lines on Sales is an error; ledger `" abc traders "` with `ABC Traders` in Tally is `skip`; same name twice in sheet is an error; key in `done` is `skip`; two identical vouchers give different keys; same number in same April-March year is `skip`, previous year is `new`; automatic type ignores number; Purchase matches reference + party; same type+date+party+total is `warn`; `sendAnyway` turns `skip` voucher to `new`, never a ledger.
- [ ] Run: FAIL. Implement. `voucherKey` = sha256 of company, type, date, number, sorted `norm(ledger):paise:debit`, nth. Run: PASS. Commit.

### Task 4: Import XML and reply
**Files:** Create `importer/src/xml.ts`; Test `importer/test/xml.test.ts`
**Produces:** `ledgerXml(company: string, l: Ledger): string`, `voucherXml(company: string, v: Voucher): string`, `parseReply(xml: string): { ok: true } | { ok: false; reason: string }`

- [ ] Tests: envelope has `<TALLYREQUEST>Import Data</TALLYREQUEST>`, `REPORTNAME` `All Masters` / `Vouchers`, `SVCURRENTCOMPANY`; debit line 1180 gives `<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-1180.00</AMOUNT>`; credit gives `No` and positive; Purchase number goes to `<REFERENCE>`, others to `<VOUCHERNUMBER>`; `&` in names escaped; no `ACTION="Alter"` or `"Delete"`.
- [ ] Reply tests: `CREATED 1, ERRORS 0` ok; `CREATED 0` + `<LINEERROR>No ledger X</LINEERROR>` gives that reason; `EXCEPTIONS 1` not ok; `ALTERED 1` not ok, reason `Tally changed an existing record. Check it.`; empty or non-XML not ok.
- [ ] Run: FAIL. Implement. Ledger tags: `NAME`, `PARENT`, `OPENINGBALANCE`, `PARTYGSTIN`, `GSTREGISTRATIONTYPE`, `ADDRESS.LIST`, `LEDSTATENAME`. Voucher: as in spec, `OBJVIEW="Accounting Voucher View"`, `ALLLEDGERENTRIES.LIST`, `PARTYLEDGERNAME`. Run: PASS. Commit.

### Task 5: Tally client and reading state
**Files:** Create `importer/src/{tally.ts,state.ts}`, `importer/test/fake-tally.ts`; Test `importer/test/state.test.ts`
**Produces:** `tallyClient(port = 9000, timeoutMs = 30000): Tally`, `class TallyOff`, `class TallyNoReply`, `listCompanies(t: Tally): Promise<string[]>`, `readState(t: Tally, company: string, fromDate: string, toDate: string): Promise<TallyState>`, `startFakeTally(opts): Promise<{ port: number; requests: string[]; close(): Promise<void> }>`

- [ ] Tests: refused port throws `TallyOff`; hang throws `TallyNoReply`; `readState` returns aliases in `ledgerNames` and `automatic: true` for an automatic voucher type; company not open throws with Tally's message; every request sent is `Export`.
- [ ] Run: FAIL. Implement with `node:http` to `127.0.0.1` only and `saxes`; copy the request shape from `agent/src/tally/requests.ts` `buildCollectionRequest` (copy, no import). Voucher date range = financial years covering the file. Run: PASS. Commit.

### Task 6: Run log and sender
**Files:** Create `importer/src/{runlog.ts,send.ts}`; Test `importer/test/send.test.ts`
**Produces:** `openRunLog(path: string): { done(): Set<string>; unknown(): Set<string>; write(key: string, outcome: "sending" | Outcome): void; resolve(key: string, inTally: boolean): void }`, `send(deps: { tally: Tally; log: RunLog; company: string; items: Item[]; shouldStop(): boolean; onResult(r: Result): void }): Promise<Result[]>`, `samePlan(a: Plan, b: Plan): boolean`

- [ ] Tests: ledgers go before vouchers; `sending` is on disk before the request; hang gives `unknown`, later items `not-sent`, one request only; log ending in `sending` counts as unknown after reopen; failed ledger skips its vouchers; stop flag sends no more; `done()` holds only `created`; `resolve(key, false)` allows re-send; `samePlan` false when a status changes.
- [ ] Run: FAIL. Implement (`appendFileSync`; unknown keys are passed to `buildPlan` inside `done`). Run: PASS. Commit.

### Task 7: HTTP server and security
**Files:** Create `importer/src/{server.ts,main.ts}`, `importer/scripts/build.mjs`; Test `importer/test/server.test.ts`
**Produces:** `startServer(deps: { tally: Tally; log: RunLog; port: number }): Promise<{ url: string; close(): Promise<void> }>`

Routes (JSON): `GET /` page, `GET /api/status`, `GET /api/template`, `GET /api/sample`, `POST /api/check?company=`, `POST /api/plan` `{sendAnyway}`, `POST /api/send` `{confirm, sendAnyway}`, `GET /api/run`, `POST /api/stop`, `POST /api/resolve` `{key,inTally}`, `GET /api/result.xlsx`.

- [ ] Tests: wrong `Host` 403; POST without `x-token` 403; no `access-control-allow-origin`; file over 5 MB 413; `confirm` not equal to company 400; plan with errors cannot send 400; second send while running 409; Tally state changed since preview 409 and zero import requests; company closed 409; full run creates and result xlsx downloads; `GET /api/sample` and `/api/template` return xlsx.
- [ ] Run: FAIL. Implement (token = `randomBytes(32)`, put into the page). Run: PASS. Commit.

### Task 8: Screens
**Files:** Create `importer/ui/` (start from `docs/superpowers/specs/2026-12-22-excel-importer-screens-src/`), `importer/README.md`; Test `importer/test/ui.test.ts`
**Consumes:** Task 7 routes.

- [ ] Test (Playwright, installed browser, fake Tally): each of the five screens and Tally-off appears; Download template and Download sample each save a file; a voucher row opens its Dr/Cr lines by keyboard; filters work; no sideways scroll at 390 px; errors show the cell (`Ledgers D4`, from a new `cell` value: add `cell: string` to `RowError` in Task 1) and can be downloaded; Next disabled with errors; Send disabled until company name matches; a ledger named `<img src=x>` shows as text.
- [ ] Run: FAIL. Build screens exactly as the screens file, sample data replaced by the Task 7 routes (no `dangerouslySetInnerHTML`; drop the preview switcher bar). Run: PASS. Screenshot and compare. Commit.

### Task 9: Trial on a real dummy company (owner's Windows PC)
**Files:** Create `importer/docs/trial.md`; Modify `MEMORY.md`, `DECISIONS.md`, `WORKFLOW.md`

- [ ] In a new dummy company import: one ledger per GST type, one voucher per Type, one with a bad ledger, the same file twice.
- [ ] Check in Tally: amounts and Dr/Cr, party, GSTIN and registration type on the ledger (TallyPrime 7 may need `LEDGSTREGDETAILS.LIST`), Purchase reference, no duplicates, automatic numbering behaviour.
- [ ] Record reply XML and wording in `trial.md`; fix Task 4/5 tags with a test for each fix.
- [ ] No use on real books until every line passes.

/**
 * Dev-only speed check for the list query: seeds 100,000 INVENTED vouchers into a throwaway encrypted store and times the
 * list calls the website makes. Nothing is read from Tally and nothing real is used.
 *
 *   cd agent && npm run mock:big          (or: node scripts/mock-agent.mjs scripts/seed-big.ts)
 *   VOUCHERS=250000 npm run mock:big
 *   KEEP=1 npm run mock:big             keeps the database (key: 64 x "ab" hex) for EXPLAIN QUERY PLAN
 */
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { openStore } from "../src/main/store/local-store";
import { openReader } from "../src/main/query";
import type { ListRequest } from "../src/main/query/types";
import type { Batch } from "../src/sync/runner";

type R = Batch["records"][number];
const N = Number(process.env["VOUCHERS"] ?? 100_000);
const KEY = "ab".repeat(32);
const dir = mkdtempSync(join(tmpdir(), "seed-big-"));
const path = join(dir, "tally.db");

let s = 12345;
const rnd = (): number => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
const int = (lo: number, hi: number): number => lo + Math.floor(rnd() * (hi - lo + 1));
const two = (n: number): string => String(n).padStart(2, "0");

const store = openStore({ path, keyHex: KEY });
const GUID = "big-co";
store.upsertCompany({ guid: GUID, name: "Big Sample Co (mock)", booksFrom: "20230401" });
const put = (entity: Batch["entity"], records: R[]): void => store.writeBatch({ company_guid: GUID, entity, records, max_alter_id: 10 });

put("ledger_groups", ["Sundry Debtors", "Sundry Creditors", "Sales Accounts", "Purchase Accounts", "Bank Accounts"].map((name) => ({ name, parent: "", guid: `g-${name}`, alter_id: 1 }) as R));
const parties: string[] = [];
const ledgers: R[] = [];
for (let i = 1; i <= 600; i++) {
  const debtor = i % 2 === 0;
  const name = `${debtor ? "Customer" : "Supplier"} ${i} Traders`;
  parties.push(name);
  ledgers.push({ name, parent: debtor ? "Sundry Debtors" : "Sundry Creditors", guid: `l-${i}`, alter_id: 2, is_deemed_positive: debtor, closing_balance: "0", opening_balance: "0" } as R);
}
ledgers.push({ name: "Sales", parent: "Sales Accounts", guid: "l-s", alter_id: 2, is_deemed_positive: false, closing_balance: "0", opening_balance: "0" } as R);
ledgers.push({ name: "Purchases", parent: "Purchase Accounts", guid: "l-p", alter_id: 2, is_deemed_positive: true, closing_balance: "0", opening_balance: "0" } as R);
ledgers.push({ name: "Bank", parent: "Bank Accounts", guid: "l-b", alter_id: 2, is_deemed_positive: true, closing_balance: "0", opening_balance: "0" } as R);
put("ledgers", ledgers);

const TYPES = ["Sales", "Purchase", "Receipt", "Payment", "Journal"] as const;
const t0 = performance.now();
const BATCH = 1000; // the store refuses a batch of more than 1000 records
for (let from = 0; from < N; from += BATCH) {
  const rows: R[] = [];
  for (let i = from; i < Math.min(N, from + BATCH); i++) {
    const type = TYPES[i % TYPES.length] as (typeof TYPES)[number];
    const party = parties[int(0, parties.length - 1)] as string;
    const amount = (int(100, 9_999_999) / 100).toFixed(2);
    const date = `${2023 + int(0, 3)}${two(int(1, 12))}${two(int(1, 28))}`;
    const sale = type === "Sales" || type === "Receipt";
    rows.push({
      voucher_number: `${type[0]}/${i + 1}`, voucher_type: type, guid: `v-${i}`, alter_id: 3 + i, date, party_ledger: party,
      narration: `Invented bill ${i + 1} for ${party.toLowerCase()}`, is_invoice: type === "Sales" || type === "Purchase", is_cancelled: i % 97 === 0, is_optional: i % 211 === 0,
      ledger_entries: [
        { ledger_name: party, is_deemed_positive: sale, amount: sale ? `-${amount}` : amount },
        { ledger_name: sale ? "Sales" : "Purchases", is_deemed_positive: !sale, amount: sale ? amount : `-${amount}` },
      ],
    } as R);
  }
  put("vouchers", rows);
}
const seedMs = performance.now() - t0;
store.close();

const q = openReader({ path, keyHex: KEY, now: () => new Date() });
const co = q.companies()[0]!.id;
const total = q.list({ kind: "vouchers", company: co, pageSize: 1 }).total;
const last = Math.ceil(total / 50) - 1;
const cases: [string, Partial<ListRequest>][] = [
  ["first page (date desc, 50 rows + totals)", {}],
  ["page 2", { page: 1 }],
  ["last page", { page: last }],
  ["search, one party (Customer 42 Traders)", { q: "Customer 42 Traders" }],
  ["search, broad (traders)", { q: "traders" }],
  ["search, voucher number (S/7777)", { q: "S/7777" }],
  ["search, no match", { q: "zzzzqq" }],
  ["sort amount desc, first page", { sort: "amount", dir: "desc" }],
  ["sort amount desc, last page", { sort: "amount", dir: "desc", page: last }],
  ["sort party A-Z, first page", { sort: "party_ledger", dir: "asc" }],
  ["type Receipt, first page", { voucherType: "Receipt" }],
  ["date range one month, first page", { dateFrom: "20250101", dateTo: "20250131" }],
  ["CSV style: 200 rows, offset 0", { pageSize: 200 }],
  ["CSV style: 200 rows, last page", { pageSize: 200, page: Math.ceil(total / 200) - 1 }],
];
const median = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] as number;
console.log(`seeded ${total.toLocaleString("en-US")} vouchers in ${(seedMs / 1000).toFixed(1)} s (db ${dir})`);
console.log("case | rows | matching | ms (median of 5)");
let worst = 0;
for (const [name, extra] of cases) {
  const ms: number[] = [];
  let r = q.list({ kind: "vouchers", company: co, ...extra });
  for (let i = 0; i < 5; i++) {
    const t = performance.now();
    r = q.list({ kind: "vouchers", company: co, ...extra });
    ms.push(performance.now() - t);
  }
  const m = median(ms);
  worst = Math.max(worst, m);
  console.log(`${name} | ${r.rows.length} | ${r.total.toLocaleString("en-US")} | ${m.toFixed(0)}${m >= 300 ? "  <-- SLOW" : ""}`);
}
const others: [string, () => unknown][] = [
  ["dashboard figures", () => q.kpis({ company: co })],
  ["monthly figures", () => q.monthly({ company: co })],
  ["sales register, financial year", () => q.report({ kind: "sales-register", company: co, dateFrom: "20250401", dateTo: "20260331" })],
  ["profit and loss, all dates", () => q.report({ kind: "profit-loss", company: co })],
  ["analytics", () => q.report({ kind: "analytics", company: co })],
  ["customers", () => q.list({ kind: "customers", company: co })],
];
for (const [name, run] of others) {
  const ms: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    run();
    ms.push(performance.now() - t);
  }
  console.log(`${name} | ${median(ms).toFixed(0)} ms`);
}
console.log(`worst voucher list median ${worst.toFixed(0)} ms (limit 300)`);
q.close();
if (process.env["KEEP"] === "1") console.log(`kept ${path}`);
else rmSync(dir, { recursive: true, force: true });

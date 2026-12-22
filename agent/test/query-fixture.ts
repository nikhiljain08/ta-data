import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3-multiple-ciphers";
import { openStore, type LocalStore } from "../src/main/store/local-store";
import { keyPragma } from "../src/main/dbkey";
import type { Batch } from "../src/sync/runner";

export const KEY = "ab".repeat(32);
/** Fixed "today" for every query test: FY 2026-27 runs 20260401 .. 20261219. */
export const NOW = new Date("2026-12-19T10:00:00Z");

type R = Batch["records"][number];
const b = (guid: string, entity: Batch["entity"], records: R[], max = 10): Batch => ({ company_guid: guid, entity, records, max_alter_id: max });
const group = (name: string, parent = ""): R => ({ name, parent, guid: `grp-${name}`, alter_id: 1 }) as R;
// closing is in Tally's sign convention: a debit balance is negative (seen on live TallyPrime 7, Plan 0).
const ledger = (name: string, parent: string, deemed: boolean, closing: string, extra: Record<string, unknown> = {}): R =>
  ({ name, parent, guid: `l-${name}`, alter_id: 2, is_deemed_positive: deemed, closing_balance: closing, opening_balance: "0", ...extra }) as R;
type Leg = [string, boolean, string];
function voucher(no: string, type: string, date: string, party: string, legs: Leg[], extra: Record<string, unknown> = {}): R {
  return {
    voucher_number: no, voucher_type: type, guid: `v-${type}-${no}`, alter_id: 3, date, party_ledger: party, narration: `narr ${no}`,
    is_invoice: true, is_cancelled: false, is_optional: false,
    ledger_entries: legs.map(([ledger_name, is_deemed_positive, amount]) => ({ ledger_name, is_deemed_positive, amount })),
    ...extra,
  } as R;
}

export interface Fixture {
  path: string;
  store: LocalStore;
  ids: Record<"acme" | "beta" | "gamma" | "delta", number>;
  /** Raw writer connection for tests that need to set timestamps. */
  raw(sql: string, ...p: (string | number)[]): void;
  close(): void;
}

/**
 * Acme (INR) is the rich company, Beta (INR) is small, Gamma uses USD, Delta never synced.
 * Expected Acme numbers (FY 20260401..20261219): sales 1400, purchases 400, receivable 1500.50,
 * payable 700.25, cash/bank 4800.00, stock value 1334.5678.
 */
export function seed(): Fixture {
  const dir = mkdtempSync(join(tmpdir(), "query-"));
  const path = join(dir, "tally.db");
  const store = openStore({ path, keyHex: KEY });
  const co = (guid: string, name: string) => store.upsertCompany({ guid, name, booksFrom: "20240401" });
  co("g-acme", "Acme Ltd");
  co("g-beta", "Beta Traders");
  co("g-gamma", "Gamma Inc");
  co("g-delta", "Delta New");
  store.setCompanyCurrency("g-gamma", "USD");

  store.writeBatch(b("g-acme", "ledger_groups", [
    group("Sundry Debtors", "Current Assets"), group("Retail Debtors", "Sundry Debtors"), group("Sundry Creditors", "Current Liabilities"),
    group("Sales Accounts"), group("Purchase Accounts"), group("Bank Accounts", "Current Assets"),
  ]));
  store.writeBatch(b("g-acme", "ledgers", [
    ledger("Cust A", "Sundry Debtors", true, "-1000.50", { gstin: "27AAAAA0000A1Z5", state: "Maharashtra", opening_balance: "900" }),
    ledger("Cust B", "Retail Debtors", true, "-200"),
    ledger("Cust Adv", "Sundry Debtors", false, "-50"),
    ledger("Cust C", "Sundry Debtors", false, "300"),
    ledger("Supp A", "Sundry Creditors", false, "700"),
    ledger("Supp B", "Sundry Creditors", false, "0.25"),
    ledger("Sales Local", "Sales Accounts", false, "0"),
    ledger("Purchase Local", "Purchase Accounts", true, "0"),
    ledger("Output GST", "Duties & Taxes", false, "0"),
    ledger("HDFC", "Bank Accounts", true, "-5000"),
    ledger("SBI", "Bank Accounts", true, "200"),
  ]));
  store.writeBatch(b("g-acme", "stock_items", [
    { name: "Widget", guid: "s1", alter_id: 1, parent: "Hardware", base_units: "Nos", hsn_code: "8471", closing_balance: "50", closing_rate: "24.691356", closing_value: "1234.5678" },
    { name: "Gadget", guid: "s2", alter_id: 1, parent: "Hardware", base_units: "Nos", closing_balance: "10", closing_value: "100" },
  ] as R[]));
  store.writeBatch(b("g-acme", "vouchers", [
    voucher("S-1", "Sales", "20260510", "Cust A", [["Cust A", true, "-1180"], ["Sales Local", false, "1000"], ["Output GST", false, "180"]], {
      inventory_entries: [{ stock_item_name: "Widget", is_deemed_positive: false, quantity: "10", rate: "100", amount: "1000", godown_name: "Main" }],
      gst_details: [{ hsn_code: "8471", taxable_value: "1000", cgst_amount: "90", sgst_amount: "90", igst_amount: "0", gst_type: "Intra" }],
    }),
    voucher("S-2", "Sales", "20260620", "Cust B", [["Cust B", true, "-590"], ["Sales Local", false, "500"], ["Output GST", false, "90"]]),
    voucher("SR-1", "Sales Return", "20260625", "Cust A", [["Sales Local", true, "-100"], ["Cust A", false, "100"]]),
    voucher("S-3", "Sales", "20260701", "Cust A", [["Cust A", true, "-999"], ["Sales Local", false, "999"]], { is_cancelled: true }),
    voucher("S-4", "Sales", "20260702", "Cust A", [["Cust A", true, "-888"], ["Sales Local", false, "888"]], { is_optional: true }),
    voucher("S-OLD", "Sales", "20250110", "Cust A", [["Cust A", true, "-777"], ["Sales Local", false, "777"]]),
    voucher("S-FUT", "Sales", "20270101", "Cust A", [["Cust A", true, "-555"], ["Sales Local", false, "555"]]),
    voucher("P-1", "Purchase", "20260815", "Supp A", [["Purchase Local", true, "-400"], ["Supp A", false, "400"]]),
    voucher("R-1", "Receipt", "20260901", "Cust A", [["HDFC", true, "-1000"], ["Cust A", false, "1000"]]),
  ]));
  store.writeBatch(b("g-acme", "purchase_orders", [
    {
      voucher_number: "PO-1", guid: "po1", alter_id: 1, date: "20260801", party_ledger: "Supp A", narration: "first order", order_due_date: "20260901",
      items: [
        { stock_item_name: "Widget", quantity: "100", billed_qty: "40", rate: "10", amount: "1000", godown_name: "Main" },
        { stock_item_name: "Gadget", quantity: "5", billed_qty: "5", rate: "20", amount: "100" },
      ],
    },
    { voucher_number: "PO-2", guid: "po2", alter_id: 1, date: "20260802", party_ledger: "Supp B", is_cancelled: true, items: [{ stock_item_name: "Widget", quantity: "1", billed_qty: "0", rate: "1", amount: "1" }] },
    { voucher_number: "PO-3", guid: "po3", alter_id: 1, date: "20260803", party_ledger: "Supp C", items: [{ stock_item_name: "Widget", quantity: "20", billed_qty: "0", rate: "10", amount: "200" }] },
    { voucher_number: "PO-4", guid: "po4", alter_id: 1, date: "20260804", party_ledger: "Supp D", items: [{ stock_item_name: "Gadget", quantity: "15", billed_qty: "15", rate: "20", amount: "300" }] },
    { voucher_number: "PO-5", guid: "po5", alter_id: 1, date: "20260805", party_ledger: "Supp E", is_optional: true, items: [{ stock_item_name: "Gadget", quantity: "2", billed_qty: "0", rate: "25", amount: "50" }] },
  ] as R[]));

  store.writeBatch(b("g-beta", "ledgers", [ledger("B Cust", "Sundry Debtors", true, "-300"), ledger("B Sales", "Sales Accounts", false, "0")]));
  store.writeBatch(b("g-beta", "vouchers", [voucher("B-1", "Sales", "20260511", "B Cust", [["B Cust", true, "-200"], ["B Sales", false, "200"]])]));
  store.writeBatch(b("g-gamma", "ledgers", [ledger("G Cust", "Sundry Debtors", true, "-50"), ledger("G Sales", "Sales Accounts", false, "0")]));
  store.writeBatch(b("g-gamma", "vouchers", [voucher("G-1", "Sales", "20260512", "G Cust", [["G Cust", true, "-70"], ["G Sales", false, "70"]])]));

  // Acme's Stock Summary was read; Beta's was not (Beta has no stock items). Gamma and Delta: not read.
  store.applyBalances("g-acme", { ledgers: new Map(), groups: [], stock: new Map([["Widget", { quantity: "50", value: "1234.5678", rate: "24.691356" }], ["Gadget", { quantity: "10", value: "100", rate: "0" }]]) });

  const raw = (sql: string, ...p: (string | number)[]): void => {
    const d = new Database(path);
    try {
      d.pragma(keyPragma(KEY));
      d.prepare(sql).run(...p);
    } finally {
      d.close();
    }
  };
  const idOf = (g: string) => (store.selectAll("SELECT id FROM companies WHERE guid = ?", g)[0] as { id: number }).id;
  return {
    path, store, raw,
    ids: { acme: idOf("g-acme"), beta: idOf("g-beta"), gamma: idOf("g-gamma"), delta: idOf("g-delta") },
    close: () => store.close(),
  };
}

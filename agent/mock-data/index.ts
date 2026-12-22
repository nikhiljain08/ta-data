/**
 * Invented sample books for the mock agent (scripts/mock-agent.ts). EVERY name, number, GSTIN and amount here is made up
 * by a seeded random generator: nothing comes from a real company or from a real Tally. Companies are marked "(mock)".
 *
 * The shapes follow what the real sync writes (Tally's sign convention: a debit is negative, a credit positive; a
 * ledger's closing balance is its opening plus the sum of its voucher amounts), so every screen can be designed against
 * realistic, internally consistent books:
 *   A1 Sample Contracts (mock)  works contractor: running bills, retention, TDS, sub-contractors, site stores (stock value not filled, like real)
 *   B2 Sample Traders (mock)    trading firm: many parties and stock items, inventory vouchers, stock values filled
 *   C3 Sample Services (mock)   small service firm: invoices and receipts only; data is 2 days old (stale)
 *   D4 Sample Exports (mock)    USD company; its last sync failed
 *   E5 New Company (mock)       selected but never synced
 */
import { stockDates } from "../src/sync/stock-dates";
import Database from "better-sqlite3-multiple-ciphers";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { join } from "node:path";
import { keyPragma } from "../src/main/dbkey";
import { openStore, type LocalStore } from "../src/main/store/local-store";
import type { Batch } from "../src/sync/runner";

type R = Batch["records"][number];
type Side = "Dr" | "Cr";
type Leg = [ledger: string, side: Side, amount: number];

const money = (n: number): string => (Math.round(n * 100) / 100).toFixed(2);
const two = (n: number): string => String(n).padStart(2, "0");
const ymd = (d: Date): string => `${d.getUTCFullYear()}${two(d.getUTCMonth() + 1)}${two(d.getUTCDate())}`;

class Rng {
  constructor(private s: number) {}
  next(): number {
    this.s = (this.s * 1664525 + 1013904223) >>> 0;
    return this.s / 2 ** 32;
  }
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }
  pick<T>(a: readonly T[]): T {
    return a[this.int(0, a.length - 1)] as T;
  }
}

const GROUPS: [string, string][] = [
  ["Capital Account", ""], ["Loans (Liability)", ""], ["Current Liabilities", ""], ["Current Assets", ""], ["Fixed Assets", ""],
  ["Sales Accounts", ""], ["Purchase Accounts", ""], ["Direct Expenses", ""], ["Indirect Expenses", ""], ["Direct Incomes", ""], ["Indirect Incomes", ""],
  ["Sundry Debtors", "Current Assets"], ["Sundry Creditors", "Current Liabilities"], ["Bank Accounts", "Current Assets"], ["Cash-in-Hand", "Current Assets"],
  ["Duties & Taxes", "Current Liabilities"], ["Stock-in-Hand", "Current Assets"], ["Deposits (Asset)", "Current Assets"],
];

interface Book {
  name: string;
  guid: string;
  currency: string;
  /** Rows of [name, group, nature(deemed positive = debit side), opening (Tally sign), extras] */
  ledgers: { name: string; parent: string; debit: boolean; opening: number; extra?: Record<string, unknown> }[];
  vouchers: R[];
  closing: Map<string, number>;
  seq: Map<string, number>;
}

function newBook(name: string, guid: string, currency = "INR"): Book {
  return { name, guid, currency, ledgers: [], vouchers: [], closing: new Map(), seq: new Map() };
}

function addLedger(b: Book, name: string, parent: string, debit: boolean, opening = 0, extra: Record<string, unknown> = {}): void {
  b.ledgers.push({ name, parent, debit, opening, extra });
  b.closing.set(name, opening);
}

interface VOpts {
  narration?: string;
  cancelled?: boolean;
  optional?: boolean;
  invoice?: boolean;
  inventory?: { item: string; godown?: string; qty: number; rate: number; debit: boolean }[];
  gst?: { hsn: string; taxable: number; cgst: number; sgst: number; igst: number }[];
  /** Leave the entries unbalanced on purpose (a data-quality example). */
  skew?: number;
}

function addVoucher(b: Book, type: string, date: string, party: string, legs: Leg[], o: VOpts = {}): void {
  const n = (b.seq.get(type) ?? 0) + 1;
  b.seq.set(type, n);
  const entries = legs.map(([ledger_name, side, amount], i) => {
    const amt = i === 0 && o.skew !== undefined ? amount + o.skew : amount;
    const signed = side === "Dr" ? -amt : amt;
    if (o.cancelled !== true) b.closing.set(ledger_name, (b.closing.get(ledger_name) ?? 0) + signed);
    return { ledger_name, is_deemed_positive: side === "Dr", amount: money(signed) };
  });
  const prefix = type.split(" ").map((w) => w[0]).join("").toUpperCase();
  b.vouchers.push({
    voucher_number: `${prefix}/${date.slice(2, 4)}-${String(n).padStart(4, "0")}`, voucher_type: type, guid: `mock-${b.guid}-${type}-${n}`, alter_id: 1000 + b.vouchers.length,
    date, party_ledger: party, narration: o.narration ?? "", is_invoice: o.invoice ?? false, is_cancelled: o.cancelled ?? false, is_optional: o.optional ?? false,
    ledger_entries: entries,
    ...(o.inventory === undefined ? {} : {
      inventory_entries: o.inventory.map((i) => ({ stock_item_name: i.item, is_deemed_positive: i.debit, quantity: String(i.qty), rate: money(i.rate), amount: money(i.qty * i.rate), godown_name: i.godown ?? "" })),
    }),
    ...(o.gst === undefined ? {} : {
      gst_details: o.gst.map((g) => ({ hsn_code: g.hsn, taxable_value: money(g.taxable), cgst_amount: money(g.cgst), sgst_amount: money(g.sgst), igst_amount: money(g.igst), gst_type: g.igst > 0 ? "Inter" : "Intra" })),
    }),
  } as R);
}

const FAKE_STATES = ["Maharashtra", "Gujarat", "Karnataka", "Tamil Nadu", "Rajasthan", "Telangana"] as const;
const person = (r: Rng, i: number, kind: string) => ({
  gstin: `27MOCK${String(1000 + i).slice(-4)}M1Z${r.int(0, 9)}`,
  pan: `MOCK${String(1000 + i).slice(-4)}M`,
  state: r.pick(FAKE_STATES),
  mobile: `90000${String(10000 + i).slice(-5)}`,
  email: `${kind}${i}@mock.example`,
  pincode: String(400001 + i),
  address: [`Plot ${i + 1}, Mock Industrial Area`, `Mock City ${(i % 7) + 1}`],
  gst_registration_type: "Regular",
});

const daysBetween = (a: Date, b: Date): number => Math.floor((b.getTime() - a.getTime()) / 86_400_000);
const dateIn = (r: Rng, from: Date, to: Date): string => ymd(new Date(from.getTime() + r.int(0, Math.max(0, daysBetween(from, to))) * 86_400_000));

// ---- A1: works contractor ---------------------------------------------------------------------------------------

function contractor(now: Date, fyStart: Date, lastFyStart: Date, mult = 1): Book {
  const r = new Rng(101);
  const b = newBook("A1 Sample Contracts (mock)", "mock-contracts");
  const clients = ["Mock Municipal Corporation", "Mock Highways Department", "Mock Water Board", "Mock Metro Rail Ltd", "Mock Housing Authority", "Mock Builders Pvt Ltd", "Mock Realty Developers", "Mock Port Trust", "Mock Education Dept", "Mock Industrial Park Ltd"];
  const subs = ["Mock Civil Works A", "Mock Shuttering Contractors", "Mock Electrical Services", "Mock Plumbing Co", "Mock Earthmovers", "Mock Waterproofing Co", "Mock Painting Contractors", "Mock Fabricators"];
  const suppliers = ["Mock Cement Dealers", "Mock Steel Traders", "Mock Aggregates Supply", "Mock Bricks & Blocks", "Mock Hardware Stores", "Mock Pipes & Fittings", "Mock Ready Mix", "Mock Fuel Station"];
  const more = Math.min(80, Math.round(mult / 2));
  for (let i = 0; i < more; i++) {
    clients.push(`Mock Client ${i + 11}`);
    subs.push(`Mock Sub-Contractor ${i + 9}`);
    suppliers.push(`Mock Supplier ${i + 9}`);
  }
  clients.forEach((c, i) => addLedger(b, c, "Sundry Debtors", true, -r.int(0, 3) * 150000, person(r, i, "client")));
  subs.forEach((c, i) => addLedger(b, c, "Sundry Creditors", false, r.int(0, 2) * 90000, person(r, 20 + i, "sub")));
  suppliers.forEach((c, i) => addLedger(b, c, "Sundry Creditors", false, r.int(0, 2) * 60000, person(r, 40 + i, "supp")));
  for (const [n, p, d, o] of [
    ["HDFC Current A/c (mock)", "Bank Accounts", true, -2500000], ["Mock Bank OD A/c", "Bank Accounts", true, 0], ["Cash", "Cash-in-Hand", true, -150000],
    ["Retention Receivable", "Current Assets", true, 0], ["TDS Receivable", "Current Assets", true, 0], ["Security Deposits", "Deposits (Asset)", true, -800000],
    ["Input CGST", "Duties & Taxes", true, 0], ["Input SGST", "Duties & Taxes", true, 0], ["Output CGST", "Duties & Taxes", false, 0], ["Output SGST", "Duties & Taxes", false, 0], ["TDS Payable", "Duties & Taxes", false, 0],
    ["Works Contract Income", "Sales Accounts", false, 0], ["Material Purchases", "Purchase Accounts", true, 0], ["Sub-Contract Charges", "Direct Expenses", true, 0],
    ["Labour Charges", "Direct Expenses", true, 0], ["Machinery Hire", "Direct Expenses", true, 0], ["Site Expenses", "Direct Expenses", true, 0],
    ["Salaries", "Indirect Expenses", true, 0], ["Office Rent", "Indirect Expenses", true, 0], ["Bank Charges", "Indirect Expenses", true, 0], ["Interest Received", "Indirect Incomes", false, 0],
    ["Proprietor's Capital", "Capital Account", false, 6000000], ["Machinery Loan", "Loans (Liability)", false, 1500000],
  ] as [string, string, boolean, number][]) addLedger(b, n, p, d, o);

  return books(b, r, clients, subs, suppliers, "HDFC Current A/c (mock)", now, fyStart, lastFyStart, mult);
}

const QTY: Record<string, [number, number]> = { Cement: [50, 500], "TMT Steel 12mm": [1, 20], "River Sand": [10, 100], "Aggregate 20mm": [10, 100], "Red Bricks": [1000, 10000], "PVC Pipe 110mm": [20, 200] };

/** The contractor's vouchers, balanced except one deliberate example. `mult` scales the volume (1 = about 580 vouchers). */
function books(b: Book, r: Rng, clients: string[], subs: string[], suppliers: string[], bank: string, now: Date, fyStart: Date, lastFyStart: Date, mult: number): Book {
  const yesterday = new Date(now.getTime() - 86_400_000);
  const spans: [Date, Date, number][] = [[lastFyStart, new Date(fyStart.getTime() - 86_400_000), 1], [fyStart, yesterday, 2]];
  const rates: Record<string, number> = { Cement: 380, "TMT Steel 12mm": 62000, "River Sand": 1500, "Aggregate 20mm": 1300, "Red Bricks": 9, "PVC Pipe 110mm": 420 };
  const items = Object.keys(rates);
  for (const [from, to, scale] of spans) {
    const k = scale * mult;
    const before = new Map(b.closing);
    const bills = new Map<string, number>();
    const bump = (p: string): void => void bills.set(p, (bills.get(p) ?? 0) + 1);
    for (let i = 0; i < 35 * k; i++) {
      const client = r.pick(clients);
      bump(client);
      const base = r.int(8, 90) * 10000;
      const gst = base * 0.09;
      const retention = base * 0.05;
      const tds = base * 0.02;
      addVoucher(b, "Sales", dateIn(r, from, to), client, [[client, "Dr", base + 2 * gst - retention - tds], ["Retention Receivable", "Dr", retention], ["TDS Receivable", "Dr", tds], ["Works Contract Income", "Cr", base], ["Output CGST", "Cr", gst], ["Output SGST", "Cr", gst]],
        { invoice: true, narration: `Running bill ${i + 1} for work executed`, gst: [{ hsn: "9954", taxable: base, cgst: gst, sgst: gst, igst: 0 }], cancelled: scale === 2 && i % 211 === 7 });
    }
    for (let i = 0; i < 28 * k; i++) {
      const supp = r.pick(suppliers);
      bump(supp);
      const item = r.pick(items);
      const [qlo, qhi] = QTY[item] ?? [5, 200];
      const qty = r.int(qlo, qhi);
      const rate = rates[item] ?? 100;
      const base = qty * rate;
      const gst = base * 0.09;
      addVoucher(b, "Purchase", dateIn(r, from, to), supp, [["Material Purchases", "Dr", base], ["Input CGST", "Dr", gst], ["Input SGST", "Dr", gst], [supp, "Cr", base + 2 * gst]],
        { invoice: true, inventory: [{ item, godown: r.pick(["Site A", "Site B", "Main Store"]), qty, rate, debit: true }], gst: [{ hsn: "2523", taxable: base, cgst: gst, sgst: gst, igst: 0 }] });
    }
    for (let i = 0; i < 14 * k; i++) {
      const sub = r.pick(subs);
      bump(sub);
      const base = r.int(3, 40) * 10000;
      const gst = base * 0.09;
      const tds = base * 0.01;
      addVoucher(b, "Purchase", dateIn(r, from, to), sub, [["Sub-Contract Charges", "Dr", base], ["Input CGST", "Dr", gst], ["Input SGST", "Dr", gst], ["TDS Payable", "Cr", tds], [sub, "Cr", base + 2 * gst - tds]], { narration: "Sub-contractor bill, TDS 1% deducted" });
    }
    // Settle most of what each party was billed in this span, in a few part receipts or payments.
    for (const [party, count] of bills) {
      const isClient = clients.includes(party);
      const billed = Math.abs((b.closing.get(party) ?? 0) - (before.get(party) ?? 0));
      const share = billed * (isClient ? 0.8 : 0.85);
      const parts = Math.max(1, Math.round(count * 1.2));
      for (let i = 0; i < parts; i++) {
        const amt = Math.max(1000, Math.round(((share / parts) * (0.7 + r.next() * 0.6)) / 100) * 100);
        if (isClient) addVoucher(b, "Receipt", dateIn(r, from, to), party, [[bank, "Dr", amt], [party, "Cr", amt]], { narration: "Against running bill" });
        else addVoucher(b, "Payment", dateIn(r, from, to), party, [[party, "Dr", amt], [bank, "Cr", amt]], { narration: "Part payment" });
      }
    }
    for (let i = 0; i < 30 * k; i++) {
      const e = r.pick(["Labour Charges", "Machinery Hire", "Site Expenses", "Salaries", "Office Rent", "Bank Charges"]);
      const amt = r.int(1, 25) * 5000;
      addVoucher(b, "Payment", dateIn(r, from, to), e, [[e, "Dr", amt], [r.pick([bank, "Cash"]), "Cr", amt]]);
    }
    for (let i = 0; i < 4 * k; i++) addVoucher(b, "Contra", dateIn(r, from, to), "Cash", [["Cash", "Dr", 50000], [bank, "Cr", 50000]], { narration: "Cash withdrawn for site" });
    for (let i = 0; i < Math.max(1, Math.round(k / 4)); i++) addVoucher(b, "Journal", dateIn(r, from, to), "TDS Payable", [["TDS Payable", "Dr", 25000], [bank, "Cr", 25000]], { narration: "TDS deposited with the government" });
  }
  addVoucher(b, "Journal", ymd(new Date(now.getTime() - 3 * 86_400_000)), "Site Expenses", [["Site Expenses", "Dr", 12000], ["Cash", "Cr", 12000]], { narration: "MOCK: intentionally unbalanced voucher (data-quality example)", skew: 750 });
  addVoucher(b, "Sales", ymd(new Date(now.getTime() - 2 * 86_400_000)), clients[0] as string, [[clients[0] as string, "Dr", 118000], ["Works Contract Income", "Cr", 100000], ["Output CGST", "Cr", 9000], ["Output SGST", "Cr", 9000]], { invoice: true, optional: true, narration: "MOCK: optional (draft) voucher" });
  return b;
}

// ---- B2: trader -------------------------------------------------------------------------------------------------

const TRADE_ITEMS = ["Steel Bolt M10", "Steel Nut M10", "Washer 10mm", "Hex Screw 25mm", "Door Hinge", "Padlock 50mm", "Drill Bit Set", "Angle Grinder", "Welding Rod 3.15", "Paint Primer 20L", "Enamel White 4L", "PVC Tape", "Copper Wire 2.5mm", "Switch 6A", "MCB 16A", "LED Bulb 9W", "Tube Light 20W", "Ceiling Fan", "Water Tap", "Garden Hose 15m", "Cement Bag 50kg", "Wall Putty 20kg", "Tile Adhesive 20kg", "Safety Helmet", "Safety Gloves", "Measuring Tape 5m", "Spirit Level", "Hammer 1kg", "Plier 8in", "Screwdriver Set"];

function trader(now: Date, fyStart: Date, lastFyStart: Date): Book {
  const r = new Rng(202);
  const b = newBook("B2 Sample Traders (mock)", "mock-traders");
  const customers = Array.from({ length: 26 }, (_, i) => `Mock Retailer ${i + 1}`);
  const suppliers = Array.from({ length: 10 }, (_, i) => `Mock Wholesaler ${i + 1}`);
  customers.forEach((c, i) => addLedger(b, c, "Sundry Debtors", true, -r.int(0, 3) * 20000, person(r, i, "cust")));
  suppliers.forEach((c, i) => addLedger(b, c, "Sundry Creditors", false, r.int(0, 3) * 30000, person(r, 50 + i, "supp")));
  for (const [n, p, d, o] of [
    ["Mock Bank A/c", "Bank Accounts", true, -900000], ["Cash", "Cash-in-Hand", true, -45000], ["Output CGST", "Duties & Taxes", false, 0], ["Output SGST", "Duties & Taxes", false, 0], ["Input CGST", "Duties & Taxes", true, 0], ["Input SGST", "Duties & Taxes", true, 0],
    ["Sales", "Sales Accounts", false, 0], ["Purchases", "Purchase Accounts", true, 0], ["Freight", "Direct Expenses", true, 0], ["Shop Rent", "Indirect Expenses", true, 0], ["Staff Salary", "Indirect Expenses", true, 0], ["Capital", "Capital Account", false, 2500000],
  ] as [string, string, boolean, number][]) addLedger(b, n, p, d, o);
  const bank = "Mock Bank A/c";
  const prices = new Map(TRADE_ITEMS.map((t) => [t, r.int(8, 900)] as const));
  for (const [from, to, scale] of [[lastFyStart, new Date(fyStart.getTime() - 86_400_000), 1], [fyStart, new Date(now.getTime() - 86_400_000), 2]] as [Date, Date, number][]) {
    for (let i = 0; i < 160 * scale; i++) {
      const c = r.pick(customers);
      const lines = Array.from({ length: r.int(1, 3) }, () => {
        const item = r.pick(TRADE_ITEMS);
        const rate = prices.get(item) ?? 100;
        return { item, qty: r.int(1, 40), rate: rate * 1.2, debit: false };
      });
      const base = lines.reduce((s, l) => s + l.qty * l.rate, 0);
      const inter = i % 6 === 0;
      const gst = base * 0.09;
      addVoucher(b, "Sales", dateIn(r, from, to), c, inter ? [[c, "Dr", base * 1.18], ["Sales", "Cr", base], ["Output CGST", "Cr", base * 0.18]] : [[c, "Dr", base + 2 * gst], ["Sales", "Cr", base], ["Output CGST", "Cr", gst], ["Output SGST", "Cr", gst]],
        { invoice: true, inventory: lines.map((l) => ({ ...l, godown: "Main Shop" })), gst: [{ hsn: "7318", taxable: base, cgst: inter ? 0 : gst, sgst: inter ? 0 : gst, igst: inter ? base * 0.18 : 0 }] });
    }
    for (let i = 0; i < 60 * scale; i++) {
      const s = r.pick(suppliers);
      const lines = Array.from({ length: r.int(1, 4) }, () => {
        const item = r.pick(TRADE_ITEMS);
        return { item, qty: r.int(20, 200), rate: prices.get(item) ?? 100, debit: true };
      });
      const base = lines.reduce((x, l) => x + l.qty * l.rate, 0);
      const gst = base * 0.09;
      addVoucher(b, "Purchase", dateIn(r, from, to), s, [["Purchases", "Dr", base], ["Input CGST", "Dr", gst], ["Input SGST", "Dr", gst], [s, "Cr", base + 2 * gst]],
        { invoice: true, inventory: lines.map((l) => ({ ...l, godown: "Main Shop" })), gst: [{ hsn: "7318", taxable: base, cgst: gst, sgst: gst, igst: 0 }] });
    }
    for (let i = 0; i < 120 * scale; i++) {
      const c = r.pick(customers);
      const amt = r.int(2, 60) * 1000;
      addVoucher(b, "Receipt", dateIn(r, from, to), c, [[bank, "Dr", amt], [c, "Cr", amt]]);
    }
    for (let i = 0; i < 45 * scale; i++) {
      const s = r.pick(suppliers);
      const amt = r.int(5, 80) * 1000;
      addVoucher(b, "Payment", dateIn(r, from, to), s, [[s, "Dr", amt], [bank, "Cr", amt]]);
    }
    for (let i = 0; i < 6 * scale; i++) {
      const c = r.pick(customers);
      const amt = r.int(1, 8) * 1000;
      addVoucher(b, "Credit Note", dateIn(r, from, to), c, [["Sales", "Dr", amt], [c, "Cr", amt]], { narration: "Sales return" });
    }
  }
  return b;
}

// ---- C3 services, D4 exports -----------------------------------------------------------------------------------

function services(now: Date, fyStart: Date): Book {
  const r = new Rng(303);
  const b = newBook("C3 Sample Services (mock)", "mock-services");
  const clients = Array.from({ length: 14 }, (_, i) => `Mock Client ${i + 1}`);
  clients.forEach((c, i) => addLedger(b, c, "Sundry Debtors", true, -r.int(0, 2) * 40000, person(r, i, "client")));
  for (const [n, p, d, o] of [["Mock Bank A/c", "Bank Accounts", true, -400000], ["Consulting Income", "Sales Accounts", false, 0], ["Output CGST", "Duties & Taxes", false, 0], ["Output SGST", "Duties & Taxes", false, 0], ["TDS Receivable", "Current Assets", true, 0], ["Office Expenses", "Indirect Expenses", true, 0], ["Capital", "Capital Account", false, 300000]] as [string, string, boolean, number][]) addLedger(b, n, p, d, o);
  for (let i = 0; i < 90; i++) {
    const c = r.pick(clients);
    const base = r.int(5, 60) * 1000;
    const gst = base * 0.09;
    const tds = base * 0.1;
    addVoucher(b, "Sales", dateIn(r, fyStart, new Date(now.getTime() - 3 * 86_400_000)), c, [[c, "Dr", base + 2 * gst - tds], ["TDS Receivable", "Dr", tds], ["Consulting Income", "Cr", base], ["Output CGST", "Cr", gst], ["Output SGST", "Cr", gst]], { invoice: true, gst: [{ hsn: "9983", taxable: base, cgst: gst, sgst: gst, igst: 0 }] });
  }
  for (let i = 0; i < 70; i++) {
    const c = r.pick(clients);
    const amt = r.int(3, 50) * 1000;
    addVoucher(b, "Receipt", dateIn(r, fyStart, new Date(now.getTime() - 3 * 86_400_000)), c, [["Mock Bank A/c", "Dr", amt], [c, "Cr", amt]]);
  }
  for (let i = 0; i < 25; i++) {
    const amt = r.int(1, 12) * 1000;
    addVoucher(b, "Payment", dateIn(r, fyStart, new Date(now.getTime() - 3 * 86_400_000)), "Office Expenses", [["Office Expenses", "Dr", amt], ["Mock Bank A/c", "Cr", amt]]);
  }
  return b;
}

function exporter(now: Date, fyStart: Date): Book {
  const r = new Rng(404);
  const b = newBook("D4 Sample Exports (mock)", "mock-exports", "USD");
  const buyers = Array.from({ length: 8 }, (_, i) => `Mock Buyer ${i + 1} Inc`);
  buyers.forEach((c, i) => addLedger(b, c, "Sundry Debtors", true, -r.int(0, 2) * 5000, { ...person(r, i, "buyer"), state: "", country: r.pick(["USA", "Germany", "UAE", "Singapore"]) }));
  for (const [n, p, d, o] of [["Mock USD Bank", "Bank Accounts", true, -60000], ["Export Sales", "Sales Accounts", false, 0], ["Freight Outward", "Direct Expenses", true, 0], ["Capital", "Capital Account", false, 90000]] as [string, string, boolean, number][]) addLedger(b, n, p, d, o);
  for (let i = 0; i < 40; i++) {
    const c = r.pick(buyers);
    const amt = r.int(2, 40) * 500;
    addVoucher(b, "Sales", dateIn(r, fyStart, new Date(now.getTime() - 86_400_000)), c, [[c, "Dr", amt], ["Export Sales", "Cr", amt]], { invoice: true });
  }
  for (let i = 0; i < 25; i++) {
    const c = r.pick(buyers);
    const amt = r.int(2, 30) * 500;
    addVoucher(b, "Receipt", dateIn(r, fyStart, new Date(now.getTime() - 86_400_000)), c, [["Mock USD Bank", "Dr", amt], [c, "Cr", amt]]);
  }
  return b;
}

// ---- writing ---------------------------------------------------------------------------------------------------

const STOCK_UNITS: Record<string, string> = { Cement: "Bag", "TMT Steel 12mm": "MT", "River Sand": "Cum", "Aggregate 20mm": "Cum", "Red Bricks": "Nos", "PVC Pipe 110mm": "Mtr" };

/** What the writer needs from a store; a Collector records the calls so the books can be saved as JSON. */
interface Sink {
  upsertCompany(c: { guid: string; name: string; booksFrom: string }): void;
  setCompanyCurrency(guid: string, currency: string): void;
  writeBatch(b: Batch): unknown;
}

/** One company's books as plain data: the same batches the real sync hands the store. */
export interface MockFile {
  company: { guid: string; name: string; booksFrom: string; currency: string };
  batches: Batch[];
}

class Collector implements Sink {
  file: MockFile | null = null;
  upsertCompany(c: { guid: string; name: string; booksFrom: string }): void {
    this.file = { company: { ...c, currency: "INR" }, batches: [] };
  }
  setCompanyCurrency(_guid: string, currency: string): void {
    if (this.file) this.file.company.currency = currency;
  }
  writeBatch(b: Batch): void {
    this.file?.batches.push(b);
  }
}

function write(store: Sink, b: Book, booksFrom: string, opts: { stock: "contracts" | "trade" | "none"; stockValues: boolean }): void {
  store.upsertCompany({ guid: b.guid, name: b.name, booksFrom });
  if (b.currency !== "INR") store.setCompanyCurrency(b.guid, b.currency);
  const put = (entity: Batch["entity"], records: R[]): void => {
    for (let i = 0; i < records.length; i += 500) store.writeBatch({ company_guid: b.guid, entity, records: records.slice(i, i + 500), max_alter_id: 5000 });
  };
  put("ledger_groups", GROUPS.map(([name, parent]) => ({ name, parent, guid: `grp-${name}`, alter_id: 1 }) as R));
  put("ledgers", b.ledgers.map((l, i) => {
    const closing = b.closing.get(l.name) ?? l.opening;
    return { name: l.name, parent: l.parent, guid: `l-${b.guid}-${i}`, alter_id: 2, is_deemed_positive: l.debit, opening_balance: money(l.opening), closing_balance: money(closing), ...l.extra } as R;
  }));
  if (opts.stock !== "none") {
    const names = opts.stock === "contracts" ? Object.keys(STOCK_UNITS) : TRADE_ITEMS;
    put("units", [...new Set(names.map((n) => STOCK_UNITS[n] ?? "Nos"))].map((name) => ({ name, guid: `u-${name}`, alter_id: 1, formal_name: name }) as R));
    put("godowns", (opts.stock === "contracts" ? ["Site A", "Site B", "Main Store"] : ["Main Shop"]).map((name) => ({ name, parent: "", guid: `gd-${name}`, alter_id: 1 }) as R));
    put("stock_groups", ["Materials", "Hardware", "Electricals"].map((name) => ({ name, parent: "", guid: `sg-${name}`, alter_id: 1 }) as R));
    const qty = new Map<string, number>();
    for (const v of b.vouchers) {
      if ((v as { is_cancelled?: boolean }).is_cancelled === true) continue;
      for (const e of ((v as { inventory_entries?: { stock_item_name: string; quantity: string; is_deemed_positive: boolean }[] }).inventory_entries ?? [])) {
        qty.set(e.stock_item_name, (qty.get(e.stock_item_name) ?? 0) + (e.is_deemed_positive ? 1 : -1) * Number(e.quantity));
      }
    }
    put("stock_items", names.map((name, i) => {
      const closing = Math.max(0, qty.get(name) ?? 0);
      const rate = 10 + ((i * 37) % 500);
      return { name, guid: `si-${b.guid}-${i}`, alter_id: 1, parent: i % 3 === 0 ? "Hardware" : i % 3 === 1 ? "Electricals" : "Materials", base_units: STOCK_UNITS[name] ?? "Nos", hsn_code: String(7300 + i), gst_applicable: "Applicable",
        ...(opts.stockValues ? { closing_balance: String(closing), closing_rate: money(rate), closing_value: money(closing * rate) } : {}) } as R;
    }));
  }
  put("vouchers", b.vouchers);
  if (opts.stock === "contracts") {
    put("purchase_orders", Array.from({ length: 6 }, (_, i) => ({
      voucher_number: `PO/${i + 1}`, guid: `po-${b.guid}-${i}`, alter_id: 1, date: b.vouchers[i * 9]?.["date"] ?? ymd(new Date()), party_ledger: b.ledgers.find((l) => l.parent === "Sundry Creditors" && l.name.includes("Cement"))?.name ?? "", narration: "Material order for site",
      order_due_date: ymd(new Date(Date.now() + (i + 3) * 86_400_000 * 5)),
      items: [{ stock_item_name: "Cement", quantity: String(200 + i * 50), billed_qty: String(i * 40), rate: "380.00", amount: money((200 + i * 50) * 380), godown_name: "Site A" }, { stock_item_name: "TMT Steel 12mm", quantity: "5", billed_qty: String(i % 3), rate: "62000.00", amount: money(5 * 62000), godown_name: "Main Store" }],
    }) as R));
  }
}

export interface MockStore {
  store: LocalStore;
  close(): void;
}

/** Builds every mock company into a new encrypted store at `path`. `now` fixes "today" so dates line up with the financial year. */
/** Makes the books from the seeded generator. Dates are anchored to `now`; the result is saved with `npm run mock:data`. */
/** `contractorMult` scales A1 (1 = about 600 vouchers; 81 = about 50,000 records). */
export function generateMockData(now: Date, o: { contractorMult?: number } = {}): MockFile[] {
  const fyYear = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  const fyStart = new Date(Date.UTC(fyYear, 3, 1));
  const lastFyStart = new Date(Date.UTC(fyYear - 1, 3, 1));
  const booksFrom = `${fyYear - 2}0401`;
  const out: MockFile[] = [];
  const add = (b: Book, opts: { stock: "contracts" | "trade" | "none"; stockValues: boolean }): void => {
    const c = new Collector();
    write(c, b, booksFrom, opts);
    if (c.file) out.push(c.file);
  };
  add(contractor(now, fyStart, lastFyStart, o.contractorMult ?? 1), { stock: "contracts", stockValues: false });
  add(trader(now, fyStart, lastFyStart), { stock: "trade", stockValues: true });
  add(services(now, fyStart), { stock: "none", stockValues: false });
  add(exporter(now, fyStart), { stock: "none", stockValues: false });
  out.push({ company: { guid: "mock-new", name: "E5 New Company (mock)", booksFrom, currency: "INR" }, batches: [] });
  return out;
}

/** Scripts run with the agent folder as the working directory (scripts/mock-agent.mjs). */
export const DATA_DIR = join(process.cwd(), "mock-data", "data");

/** The saved books (one .json or .json.gz file per company), or null when none are saved. */
export function loadMockData(dir: string): MockFile[] | null {
  if (!existsSync(dir)) return null;
  const names = readdirSync(dir).filter((f) => f.endsWith(".json") || f.endsWith(".json.gz")).sort();
  if (names.length === 0) return null;
  return names.map((n) => {
    const raw = readFileSync(join(dir, n));
    return JSON.parse((n.endsWith(".gz") ? gunzipSync(raw) : raw).toString("utf8")) as MockFile;
  });
}

export const FULL_MULT = 81;

/** Loads the saved books for `size` (data/full is gzip, about 50,000 records in A1; data/lite is small JSON); if none are saved they are generated from the fixed seed. */
export function buildMockStore(path: string, keyHex: string, now: Date, size: "full" | "lite" = "full", dataDir: string = DATA_DIR): MockStore {
  const saved = loadMockData(join(dataDir, size));
  const store = openStore({ path, keyHex });
  for (const f of saved ?? generateMockData(now, size === "full" ? { contractorMult: FULL_MULT } : {})) {
    store.upsertCompany({ guid: f.company.guid, name: f.company.name, booksFrom: f.company.booksFrom });
    if (f.company.currency !== "INR") store.setCompanyCurrency(f.company.guid, f.company.currency);
    for (const b of f.batches) store.writeBatch(b);
  }

  const raw = (sql: string, ...p: (string | number)[]): void => {
    const d = new Database(path);
    try {
      d.pragma(keyPragma(keyHex));
      d.prepare(sql).run(...p);
    } finally {
      d.close();
    }
  };
  const twoDaysAgo = new Date(now.getTime() - 2 * 86_400_000).toISOString();
  raw("UPDATE sync_runs SET started_at = ?, finished_at = ? WHERE company_id = (SELECT id FROM companies WHERE guid = 'mock-services')", twoDaysAgo, twoDaysAgo);
  raw("UPDATE sync_checkpoints SET updated_at = ? WHERE company_id = (SELECT id FROM companies WHERE guid = 'mock-services')", twoDaysAgo);
  // Traders has filled stock values, so its Stock Summary counts as read (a zero there is a real zero); Contracts has stock items but none read.
  raw("UPDATE companies SET stock_synced_at = ? WHERE guid = 'mock-traders'", now.toISOString());
  const books = store.selectAll("SELECT replace(books_from, '-', '') AS f FROM companies WHERE guid = 'mock-traders'")[0] as { f: string } | undefined;
  for (const date of books === undefined ? [] : stockDates(books.f, ymd(now))) {
    raw(`INSERT INTO stock_values (company_id, date, value)
         SELECT c.id, ?, coalesce((SELECT CAST(sum(s.closing_rate * max(0, coalesce((
                  SELECT sum(CASE WHEN e.is_deemed_positive THEN abs(e.quantity) ELSE -abs(e.quantity) END) FROM voucher_inventory_entries e JOIN vouchers v ON v.id = e.voucher_id
                   WHERE e.company_id = c.id AND e.stock_item_name = s.name AND v.is_cancelled = 0 AND v.date <= ?), 0)) / 10000) AS INTEGER)
                FROM stock_items s WHERE s.company_id = c.id), 0)
           FROM companies c WHERE c.guid = 'mock-traders'`, date, date);
  }
  store.recordFailure("mock-exports", "vouchers", "TallyTimeout");
  return { store, close: () => store.close() };
}

import { afterEach, describe, expect, it } from "vitest";
import { QueryInputError, openReader } from "../src/main/query";
import type { ListRequest, QueryApi } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
let q: (QueryApi & { close(): void }) | undefined;
afterEach(() => {
  q?.close();
  q = undefined;
  fx?.close();
});
const open = () => {
  fx = seed();
  q = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
  return q;
};
const names = (rows: { name?: unknown; voucher_number?: unknown }[]) => rows.map((r) => String(r.name ?? r.voucher_number));

describe("ledgers list", () => {
  it("all companies, default order by name, with company name and currency on every row", () => {
    const r = open().list({ kind: "ledgers", company: "all" });
    expect(r.total).toBe(15);
    expect(r.page).toBe(0);
    expect(r.pageSize).toBe(50);
    expect(names(r.rows).slice(0, 4)).toEqual(["B Cust", "B Sales", "Cust A", "Cust Adv"]);
    const cust = r.rows.find((x) => x.name === "Cust A")!;
    expect(cust).toMatchObject({ company_id: fx.ids.acme, company_name: "Acme Ltd", currency: "INR", parent: "Sundry Debtors", closing_balance: "-1000.50", opening_balance: "900.00", balance: "1000.50", gstin: "27AAAAA0000A1Z5", state: "Maharashtra" });
    expect(r.rows.find((x) => x.name === "G Cust")).toMatchObject({ currency: "USD", company_name: "Gamma Inc" });
  });

  it("balance is on the ledger's own side: positive = normal side, negative = opposite (advance, overdraft)", () => {
    const r = open().list({ kind: "ledgers", company: fx.ids.acme, q: "Supp A" });
    expect(r.rows[0]).toMatchObject({ closing_balance: "700.00", balance: "700.00" });
    expect(q!.list({ kind: "ledgers", company: fx.ids.acme, q: "SBI" }).rows[0]).toMatchObject({ closing_balance: "200.00", balance: "-200.00" });
    const adv = q!.list({ kind: "ledgers", company: fx.ids.acme, q: "Cust Adv" }).rows[0]!;
    expect(adv).toMatchObject({ closing_balance: "-50.00", balance: "-50.00" });
  });

  it("one company only", () => {
    const r = open().list({ kind: "ledgers", company: fx.ids.beta });
    expect(names(r.rows)).toEqual(["B Cust", "B Sales"]);
    expect(r.total).toBe(2);
  });

  it("search is case-insensitive over name, group, GSTIN", () => {
    const qq = open();
    expect(names(qq.list({ kind: "ledgers", company: "all", q: "CUST" }).rows)).toEqual(["B Cust", "Cust A", "Cust Adv", "Cust B", "Cust C", "G Cust"]);
    expect(names(qq.list({ kind: "ledgers", company: "all", q: "retail debtors" }).rows)).toEqual(["Cust B"]);
    expect(names(qq.list({ kind: "ledgers", company: "all", q: "27aaaaa" }).rows)).toEqual(["Cust A"]);
  });

  it("LIKE wildcards in the search are literal characters", () => {
    const qq = open();
    expect(qq.list({ kind: "ledgers", company: "all", q: "%" }).total).toBe(0);
    expect(qq.list({ kind: "ledgers", company: "all", q: "_" }).total).toBe(0);
    expect(qq.list({ kind: "ledgers", company: "all", q: "C_st" }).total).toBe(0);
    fx.store.writeBatch({ company_guid: "g-acme", entity: "ledgers", max_alter_id: 11, records: [{ name: "50% Off_Co", parent: "Sundry Debtors" }] as never });
    expect(names(qq.list({ kind: "ledgers", company: "all", q: "50%" }).rows)).toEqual(["50% Off_Co"]);
    expect(names(qq.list({ kind: "ledgers", company: "all", q: "off_co" }).rows)).toEqual(["50% Off_Co"]);
    expect(qq.list({ kind: "ledgers", company: "all", q: "\\" }).total).toBe(0);
  });

  it("filters by group names (parents); total counts only those", () => {
    const qq = open();
    const r = qq.list({ kind: "ledgers", company: fx.ids.acme, parents: ["Sundry Creditors"] });
    expect(names(r.rows)).toEqual(["Supp A", "Supp B"]);
    expect(r.total).toBe(2);
    const two = qq.list({ kind: "ledgers", company: "all", parents: ["Sundry Creditors", "Sales Accounts"], pageSize: 200 });
    expect(two.total).toBe(two.rows.length);
    expect(new Set(two.rows.map((x) => x.parent))).toEqual(new Set(["Sundry Creditors", "Sales Accounts"]));
    expect(qq.list({ kind: "ledgers", company: "all", parents: [] }).total).toBe(0);
    expect(qq.list({ kind: "ledgers", company: "all", parents: ["Sundry Creditors' OR 1=1 --"] }).total).toBe(0);
  });

  describe("parents expand to sub-groups", () => {
    const grp = (name: string, parent: string) => ({ name, parent, guid: `grp-${name}`, alter_id: 5 }) as never;
    const led = (name: string, parent: string) => ({ name, parent, guid: `l-${name}`, alter_id: 5, is_deemed_positive: false, closing_balance: "10", opening_balance: "0" }) as never;
    const write = (entity: "ledger_groups" | "ledgers", records: never[]) =>
      fx.store.writeBatch({ company_guid: "g-acme", entity, records, max_alter_id: 20 });

    it("a ledger one level below a given group is included, an unrelated group is not", () => {
      const qq = open();
      const r = qq.list({ kind: "ledgers", company: fx.ids.acme, parents: ["Sundry Debtors"] });
      expect(names(r.rows)).toEqual(["Cust A", "Cust Adv", "Cust B", "Cust C"]);
      expect(r.total).toBe(4);
      expect(names(r.rows)).not.toContain("Supp A");
    });

    it("two levels of nesting, and the old direct-group result is unchanged for a leaf group", () => {
      const qq = open();
      write("ledger_groups", [grp("North Debtors", "Retail Debtors")]);
      write("ledgers", [led("Cust N", "North Debtors")]);
      const r = qq.list({ kind: "ledgers", company: fx.ids.acme, parents: ["Sundry Debtors"] });
      expect(names(r.rows)).toEqual(["Cust A", "Cust Adv", "Cust B", "Cust C", "Cust N"]);
      expect(r.total).toBe(5);
      expect(names(qq.list({ kind: "ledgers", company: fx.ids.acme, parents: ["Retail Debtors"] }).rows)).toEqual(["Cust B", "Cust N"]);
      expect(names(qq.list({ kind: "ledgers", company: fx.ids.acme, parents: ["Sundry Creditors"] }).rows)).toEqual(["Supp A", "Supp B"]);
    });

    it("works across companies and paging counts the expanded set", () => {
      const qq = open();
      const r = qq.list({ kind: "ledgers", company: "all", parents: ["Sundry Debtors"], pageSize: 2 });
      expect(r.total).toBe(6);
      expect(r.rows).toHaveLength(2);
    });

    it("a group may sit under a given group in one company only; another company's tree does not leak", () => {
      const qq = open();
      fx.store.writeBatch({ company_guid: "g-beta", entity: "ledgers", records: [led("B Retail", "Retail Debtors")], max_alter_id: 20 });
      const beta = qq.list({ kind: "ledgers", company: "all", parents: ["Sundry Debtors"], pageSize: 200 });
      expect(names(beta.rows)).not.toContain("B Retail");
    });

    it("a cycle in the group tree ends and still matches", () => {
      const qq = open();
      write("ledger_groups", [grp("Loop A", "Loop B"), grp("Loop B", "Loop A")]);
      write("ledgers", [led("Looped", "Loop B")]);
      const r = qq.list({ kind: "ledgers", company: fx.ids.acme, parents: ["Loop A"] });
      expect(names(r.rows)).toEqual(["Looped"]);
    });
  });

  it("sorts by balance in both directions", () => {
    const qq = open();
    const desc = qq.list({ kind: "ledgers", company: fx.ids.acme, sort: "balance", dir: "desc" });
    expect(names(desc.rows).slice(0, 3)).toEqual(["HDFC", "Cust A", "Supp A"]);
    const asc = qq.list({ kind: "ledgers", company: fx.ids.acme, sort: "balance", dir: "asc" });
    expect(names(asc.rows).slice(0, 2)).toEqual(["SBI", "Cust Adv"]);
  });

  it("paging is stable: pages never repeat or skip a row, also with tied sort keys", () => {
    const qq = open();
    const seen: unknown[] = [];
    for (let page = 0; page < 6; page++) {
      const r = qq.list({ kind: "ledgers", company: "all", sort: "parent", dir: "asc", page, pageSize: 3 });
      expect(r.total).toBe(15);
      expect(r.rows.length).toBe(page < 5 ? 3 : 0);
      seen.push(...r.rows.map((x) => x.id));
    }
    expect(new Set(seen).size).toBe(15);
    const whole = qq.list({ kind: "ledgers", company: "all", sort: "parent", dir: "asc", pageSize: 200 });
    expect(whole.rows.map((x) => x.id)).toEqual(seen);
  });

  it("a page past the end is empty but still reports the total", () => {
    const r = open().list({ kind: "ledgers", company: "all", page: 50 });
    expect(r.rows).toEqual([]);
    expect(r.total).toBe(15);
  });

  it("has no totals: balances on opposite sides are not meaningful to add up", () => {
    expect(open().list({ kind: "ledgers", company: "all" }).totals).toEqual([]);
  });

  it("lists the sort keys it accepts", () => {
    expect(open().list({ kind: "ledgers", company: "all" }).sortable).toEqual(["name", "parent", "balance", "closing_balance", "opening_balance", "gstin", "state"]);
  });
});

describe("vouchers list", () => {
  it("newest first by default; amount is the debit total; flags are booleans", () => {
    const r = open().list({ kind: "vouchers", company: fx.ids.acme });
    expect(r.total).toBe(9);
    expect(names(r.rows).slice(0, 3)).toEqual(["S-FUT", "R-1", "P-1"]);
    const s1 = r.rows.find((x) => x.voucher_number === "S-1")!;
    expect(s1).toMatchObject({ voucher_type: "Sales", date: "20260510", party_ledger: "Cust A", amount: "1180.00", is_cancelled: false, is_optional: false, is_invoice: true, company_name: "Acme Ltd", currency: "INR" });
    expect(r.rows.find((x) => x.voucher_number === "S-3")).toMatchObject({ is_cancelled: true });
  });

  it("filters by type and date range; search covers number, party and narration", () => {
    const qq = open();
    expect(names(qq.list({ kind: "vouchers", company: fx.ids.acme, voucherType: "Receipt" }).rows)).toEqual(["R-1"]);
    expect(names(qq.list({ kind: "vouchers", company: fx.ids.acme, dateFrom: "20260601", dateTo: "20260831" }).rows)).toEqual(["P-1", "S-4", "S-3", "SR-1", "S-2"]);
    expect(names(qq.list({ kind: "vouchers", company: fx.ids.acme, q: "narr s-2" }).rows)).toEqual(["S-2"]);
    expect(names(qq.list({ kind: "vouchers", company: "all", q: "B Cust" }).rows)).toEqual(["B-1"]);
  });

  it("totals: false skips the totals (a full export does not need them) and changes nothing else", () => {
    const qq = open();
    const withT = qq.list({ kind: "vouchers", company: fx.ids.acme });
    const without = qq.list({ kind: "vouchers", company: fx.ids.acme, totals: false });
    expect(withT.totals.length).toBeGreaterThan(0);
    expect(without.totals).toEqual([]);
    expect({ ...without, totals: withT.totals }).toEqual(withT);
    expect(() => qq.list({ kind: "vouchers", company: fx.ids.acme, totals: "no" as unknown as boolean })).toThrow(QueryInputError);
  });

  it("totals per currency leave out cancelled and optional vouchers", () => {
    const qq = open();
    // Acme debit totals: 1180 + 590 + 100 + 777 + 555 + 400 + 1000 (S-3 and S-4 are cancelled/optional).
    expect(qq.list({ kind: "vouchers", company: fx.ids.acme }).totals).toEqual([{ currency: "INR", amount: "4602.00" }]);
    expect(qq.list({ kind: "vouchers", company: "all" }).totals).toEqual([
      { currency: "INR", amount: "4802.00" },
      { currency: "USD", amount: "70.00" },
    ]);
  });

  it("sorts by amount and by voucher number", () => {
    const qq = open();
    expect(names(qq.list({ kind: "vouchers", company: fx.ids.acme, sort: "amount", dir: "desc" }).rows)[0]).toBe("S-1");
    expect(names(qq.list({ kind: "vouchers", company: fx.ids.acme, sort: "voucher_number", dir: "asc" }).rows)[0]).toBe("P-1");
  });
});

describe("stock items list", () => {
  it("rows with quantity, rate and value as decimal text; total value", () => {
    const r = open().list({ kind: "stock-items", company: "all", sort: "closing_value", dir: "desc" });
    expect(names(r.rows)).toEqual(["Widget", "Gadget"]);
    expect(r.rows[0]).toMatchObject({ parent: "Hardware", base_units: "Nos", hsn_code: "8471", closing_balance: "50.00", closing_rate: "24.6914", closing_value: "1234.5678", company_name: "Acme Ltd" });
    expect(r.totals).toEqual([{ currency: "INR", amount: "1334.5678" }]);
  });

  it("each row says whether its company's Stock Summary was read (stock_synced), so a zero can be a real zero", () => {
    const qq = open();
    expect(qq.list({ kind: "stock-items", company: "all" }).rows.map((r) => r["stock_synced"])).toEqual([true, true]);
    fx.store.writeBatch({ company_guid: "g-beta", entity: "stock_items", records: [{ name: "Nut", guid: "s9", alter_id: 1, parent: "Hardware" }] as never, max_alter_id: 1 });
    const rows = qq.list({ kind: "stock-items", company: "all", sort: "name", dir: "asc" }).rows;
    expect(rows.map((r) => [r["name"], r["stock_synced"]])).toEqual([["Gadget", true], ["Nut", false], ["Widget", true]]);
  });

  it("the stock item detail carries the same flag", () => {
    const qq = open();
    const id = (fx.store.selectAll("SELECT id FROM stock_items WHERE name = 'Widget'")[0] as { id: number }).id;
    expect(qq.detail({ kind: "stock-item", company: "all", id })!.row["stock_synced"]).toBe(true);
  });

  it("search by name or HSN", () => {
    const qq = open();
    expect(names(qq.list({ kind: "stock-items", company: "all", q: "gad" }).rows)).toEqual(["Gadget"]);
    expect(names(qq.list({ kind: "stock-items", company: "all", q: "8471" }).rows)).toEqual(["Widget"]);
  });
});

describe("purchase orders list", () => {
  it("amount, ordered, billed and pending come from the items", () => {
    const r = open().list({ kind: "purchase-orders", company: "all" });
    expect(r.total).toBe(5);
    const po1 = r.rows.find((x) => x.voucher_number === "PO-1")!;
    expect(po1).toMatchObject({ date: "20260801", party_ledger: "Supp A", order_due_date: "20260901", amount: "1100.00", ordered_qty: "105.00", billed_qty: "45.00", pending_qty: "60.00", is_cancelled: false, item_count: 2 });
    expect(r.rows.find((x) => x.voucher_number === "PO-2")).toMatchObject({ is_cancelled: true, amount: "1.00" });
  });

  it("totals leave out cancelled and optional orders", () => {
    expect(open().list({ kind: "purchase-orders", company: "all" }).totals).toEqual([{ currency: "INR", amount: "1600.00" }]);
  });

  it("search and date filter", () => {
    const qq = open();
    expect(names(qq.list({ kind: "purchase-orders", company: "all", q: "supp b" }).rows)).toEqual(["PO-2"]);
    expect(names(qq.list({ kind: "purchase-orders", company: "all", dateFrom: "20260802", dateTo: "20260802" }).rows)).toEqual(["PO-2"]);
  });

  describe("status filter", () => {
    const po = (poStatus: string | undefined) => open().list({ kind: "purchase-orders", company: "all", sort: "voucher_number", dir: "asc", ...(poStatus === undefined ? {} : { poStatus }) } as ListRequest);
    it("pending = not cancelled, not optional, not fully billed (not billed or part billed)", () => {
      expect(names(po("pending").rows)).toEqual(["PO-1", "PO-3"]);
    });
    it("billed = fully billed", () => expect(names(po("billed").rows)).toEqual(["PO-4"]));
    it("cancelled", () => expect(names(po("cancelled").rows)).toEqual(["PO-2"]));
    it("count and totals follow the filter", () => {
      expect(po("pending").total).toBe(2);
      expect(po("pending").totals).toEqual([{ currency: "INR", amount: "1300.00" }]);
      expect(po("billed").totals).toEqual([{ currency: "INR", amount: "300.00" }]);
      expect(po("cancelled").total).toBe(1);
      expect(po("cancelled").totals).toEqual([{ currency: "INR", amount: "0.00" }]);
    });
    it("combines with search and paging", () => {
      expect(names(open().list({ kind: "purchase-orders", company: "all", poStatus: "pending", q: "supp c" }).rows)).toEqual(["PO-3"]);
      const p2 = open().list({ kind: "purchase-orders", company: "all", poStatus: "pending", pageSize: 1, page: 1, sort: "voucher_number", dir: "asc" });
      expect(p2.total).toBe(2);
      expect(names(p2.rows)).toEqual(["PO-3"]);
    });
    it("refuses other values and other lists", () => {
      for (const v of ["optional", "all", "PENDING", "", "pending; DROP TABLE x", 1, true])
        expect(() => open().list({ kind: "purchase-orders", company: "all", poStatus: v } as unknown as ListRequest)).toThrow(QueryInputError);
      expect(() => open().list({ kind: "vouchers", company: "all", poStatus: "pending" } as unknown as ListRequest)).toThrow(QueryInputError);
    });
  });
});

describe("list input is validated", () => {
  const bad: [string, Partial<ListRequest>][] = [
    ["page size 0", { pageSize: 0 }],
    ["page size over the cap", { pageSize: 201 }],
    ["negative page size", { pageSize: -5 }],
    ["fractional page size", { pageSize: 1.5 }],
    ["text page size", { pageSize: "10" as unknown as number }],
    ["negative page", { page: -1 }],
    ["huge page", { page: 100_001 }],
    ["fractional page", { page: 0.5 }],
    ["NaN page", { page: NaN }],
    ["search over 100 characters", { q: "x".repeat(101) }],
    ["non-text search", { q: 5 as unknown as string }],
    ["unknown sort", { sort: "password" }],
    ["unknown direction", { dir: "sideways" as "asc" }],
    ["unknown kind", { kind: "users" as "ledgers" }],
    ["bad company", { company: "everything" as "all" }],
    ["zero company", { company: 0 }],
    ["bad date", { kind: "vouchers", dateFrom: "2026-01-01" }],
    ["parents on another list", { kind: "vouchers", parents: ["x"] }],
    ["parents not a list", { parents: "Sundry Debtors" as unknown as string[] }],
    ["parents with a non-text entry", { parents: [1] as unknown as string[] }],
    ["too many parents", { parents: Array.from({ length: 21 }, (_, i) => `g${i}`) }],
    ["voucher type on another list", { kind: "ledgers", voucherType: "Sales" }],
    ["dates on a ledger list", { kind: "ledgers", dateFrom: "20260101" }],
  ];
  it.each(bad)("rejects %s", (_n, patch) => {
    const qq = open();
    expect(() => qq.list({ kind: "ledgers", company: "all", ...patch })).toThrow(QueryInputError);
  });

  it("rejects a request that is not an object", () => {
    const qq = open();
    for (const v of [null, undefined, "ledgers", 5, []]) expect(() => qq.list(v as never)).toThrow(QueryInputError);
  });

  it("accepts the boundary values", () => {
    const qq = open();
    expect(qq.list({ kind: "ledgers", company: "all", pageSize: 1 }).rows).toHaveLength(1);
    expect(qq.list({ kind: "ledgers", company: "all", pageSize: 200, page: 100_000, q: "x".repeat(100) }).rows).toEqual([]);
  });

  it("blank search means no search", () => {
    expect(open().list({ kind: "ledgers", company: "all", q: "   " }).total).toBe(15);
  });
});

describe("customers and suppliers lists (by usage on vouchers)", () => {
  it("customers are the parties on live Sales vouchers, one row per company and party", () => {
    const r = open().list({ kind: "customers", company: "all", sort: "name", dir: "asc" });
    expect(r.rows.map((x) => x.name)).toEqual(["B Cust", "Cust A", "Cust B", "G Cust"]);
    expect(r.total).toBe(4);
  });

  it("counts only live sales vouchers: cancelled, optional, returns and receipts are left out", () => {
    const a = open().list({ kind: "customers", company: fx.ids.acme, q: "Cust A" }).rows[0]!;
    expect(a).toMatchObject({ name: "Cust A", voucher_count: 3, last_date: "20270101", billed: "2512.00", balance: "1000.50", closing_balance: "-1000.50", gstin: "27AAAAA0000A1Z5", currency: "INR" });
    expect(typeof a["ledger_id"]).toBe("number");
  });

  it("suppliers come from Purchase vouchers", () => {
    const r = open().list({ kind: "suppliers", company: "all" });
    expect(r.rows.map((x) => x.name)).toEqual(["Supp A"]);
    expect(r.rows[0]).toMatchObject({ voucher_count: 1, last_date: "20260815", billed: "400.00" });
  });

  it("a party with no ledger row still lists, with an empty balance", () => {
    const qq = open();
    fx.store.writeBatch({ company_guid: "g-acme", entity: "vouchers", max_alter_id: 12, records: [{ voucher_number: "S-X", voucher_type: "Sales", guid: "vx", alter_id: 12, date: "20260801", party_ledger: "Ghost Cust", narration: "", ledger_entries: [], inventory_entries: [], gst_details: [] }] as never });
    const g = qq.list({ kind: "customers", company: fx.ids.acme, q: "Ghost" }).rows[0]!;
    expect(g).toMatchObject({ name: "Ghost Cust", voucher_count: 1, ledger_id: null });
  });

  it("per-currency totals of billed amounts, never mixed", () => {
    const r = open().list({ kind: "customers", company: "all" });
    expect(r.totals.map((t) => t.currency)).toEqual(["INR", "USD"]);
  });

  it("search and paging work", () => {
    const qq = open();
    expect(qq.list({ kind: "customers", company: "all", q: "b cust" }).rows.map((x) => x.name)).toEqual(["B Cust"]);
    expect(qq.list({ kind: "customers", company: "all", pageSize: 2, page: 1, sort: "name", dir: "asc" }).rows).toHaveLength(2);
  });
});

import { describe, expect, it } from "vitest";
import { sortKeys } from "../../agent/src/main/query/lists";
import { CSV_PAGE, CSV_ROW_LIMIT, CsvTooLarge, KINDS, LIST_KINDS, csvChunks, isListKind, runList, type AgentCaller } from "@/lib/local/list-route";
import type { AgentRow } from "@/lib/local/adapt";

type Req = { totals?: boolean; kind: string; company: number | "all"; page: number; pageSize: number; q: string; sort: string; dir: string; voucherType?: string; parents?: string[]; poStatus?: string };

/** A fake agent holding `n` invented vouchers; pages like the real one and records every request. */
function fakeAgent(n: number, calls: Req[] = []): AgentCaller {
  const all: AgentRow[] = Array.from({ length: n }, (_, i) => ({
    id: i + 1, company_name: "Acme (mock)", currency: "INR", voucher_number: `V-${i + 1}`, voucher_type: "Sales", date: "20260102",
    party_ledger: "P, \"Q\"", narration: "=SUM(1)", amount: "10.50", is_cancelled: false, is_optional: false, secret: "must not leak",
  }));
  return (async (_name: string, b: unknown) => {
    const r = b as Req;
    calls.push(r);
    return { rows: all.slice(r.page * r.pageSize, (r.page + 1) * r.pageSize), total: n, page: r.page, pageSize: r.pageSize, totals: [{ currency: "INR", amount: "1.00" }], sortable: [] };
  }) as AgentCaller;
}
const sp = (s: string) => new URLSearchParams(s);
const collect = async (it: AsyncGenerator<string>) => {
  let s = "";
  for await (const c of it) s += c;
  return s;
};

describe("allow-list", () => {
  it("knows the six agent lists only", () => {
    expect(LIST_KINDS).toEqual(["vouchers", "ledgers", "stock-items", "purchase-orders", "customers", "suppliers"]);
    expect(isListKind("vouchers")).toBe(true);
    for (const bad of ["users", "../etc", "constructor", ""]) expect(isListKind(bad)).toBe(false);
  });
  it("sortable lists match the agent's own allow-list", () => {
    for (const k of LIST_KINDS) expect([...KINDS[k].sortable].sort()).toEqual(sortKeys(k).sort());
  });
});

describe("runList", () => {
  it("passes q, sort, dir, page (0-based) and type to the agent; keeps only known fields", async () => {
    const calls: Req[] = [];
    const out = await runList(fakeAgent(120, calls), "vouchers", 3, sp("q=abc&sort=amount&dir=desc&page=2&pageSize=25&type=sales"));
    expect(calls[0]).toMatchObject({ kind: "vouchers", company: 3, page: 1, pageSize: 25, q: "abc", sort: "amount", dir: "desc", voucherType: "Sales" });
    expect(out.rows).toHaveLength(25);
    expect(out.rows[0]).not.toHaveProperty("secret");
    expect(out.total).toBe(120);
    expect(out.totals).toEqual([{ currency: "INR", amount: "1.00" }]);
  });
  it("the stock list lets stock_synced through (the page needs it for Nil vs Not available yet)", async () => {
    const agent = (async () => ({ rows: [{ id: 1, name: "Pipe", closing_value: "0", stock_synced: true, secret: "x" }], total: 1, page: 0, pageSize: 50, totals: [], sortable: [] })) as unknown as AgentCaller;
    const out = await runList(agent, "stock-items", "all", sp(""));
    expect(out.rows[0]).toMatchObject({ stock_synced: true });
    expect(out.rows[0]).not.toHaveProperty("secret");
  });
  it("ignores a sort key the list does not have", async () => {
    const calls: Req[] = [];
    await runList(fakeAgent(5, calls), "vouchers", "all", sp("sort=password&dir=desc"));
    expect(calls[0]).toMatchObject({ sort: "date", dir: "desc" });
  });
  it("ignores an unknown type", async () => {
    const calls: Req[] = [];
    await runList(fakeAgent(5, calls), "vouchers", "all", sp("type=zzz"));
    expect(calls[0]).not.toHaveProperty("voucherType");
  });
  it("ledger type chips become group names", async () => {
    const calls: Req[] = [];
    await runList(fakeAgent(5, calls), "ledgers", "all", sp("type=Liabilities"));
    expect(calls[0]?.parents).toContain("Sundry Creditors");
    expect(calls[0]?.parents).not.toContain("Sundry Debtors");
  });
  it("purchase order status chips become the agent's poStatus", async () => {
    for (const [url, want] of [["pending", "pending"], ["billed", "billed"], ["cancelled", "cancelled"], ["Pending", "pending"]] as const) {
      const calls: Req[] = [];
      await runList(fakeAgent(5, calls), "purchase-orders", "all", sp(`status=${url}`));
      expect(calls[0]?.poStatus).toBe(want);
    }
  });
  it("an unknown status, or one on another list, filters nothing", async () => {
    const calls: Req[] = [];
    await runList(fakeAgent(5, calls), "purchase-orders", "all", sp("status=optional"));
    await runList(fakeAgent(5, calls), "purchase-orders", "all", sp("status=constructor"));
    await runList(fakeAgent(5, calls), "vouchers", "all", sp("status=pending"));
    for (const c of calls) expect(c).not.toHaveProperty("poStatus");
  });
  it("the export carries the status filter on every page", async () => {
    const calls: Req[] = [];
    await collect(csvChunks(fakeAgent(CSV_PAGE + 5, calls), "purchase-orders", "all", sp("status=pending")));
    expect(calls).toHaveLength(2);
    for (const c of calls) expect(c.poStatus).toBe("pending");
  });
  it("the export's status column uses the same wording as the chip", async () => {
    const call = (async () => ({ rows: [{ id: 1, voucher_number: "PO-1", billed_qty: "4", pending_qty: "6", is_cancelled: false, is_optional: false }], total: 1, page: 0, pageSize: 200, totals: [], sortable: [] })) as AgentCaller;
    expect(await collect(csvChunks(call, "purchase-orders", "all", sp("")))).toContain("Part billed");
  });
  it("a page past the end returns the last page", async () => {
    const calls: Req[] = [];
    const out = await runList(fakeAgent(120, calls), "vouchers", "all", sp("page=999&pageSize=50"));
    expect(calls).toHaveLength(2);
    expect(calls[1]?.page).toBe(2);
    expect(out.page).toBe(2);
    expect(out.rows).toHaveLength(20);
  });
  it("no matches stays empty (no second call)", async () => {
    const calls: Req[] = [];
    const out = await runList(fakeAgent(0, calls), "vouchers", "all", sp("page=5"));
    expect(calls).toHaveLength(1);
    expect(out.rows).toEqual([]);
  });
});

describe("csvChunks", () => {
  const lines = (s: string) => s.split("\r\n").filter((l) => l !== "");
  it("loops pages until all matching rows are out: rows == total, above one page and above 1000", async () => {
    for (const n of [0, 1, CSV_PAGE, CSV_PAGE + 1, 1234]) {
      const calls: Req[] = [];
      const csv = await collect(csvChunks(fakeAgent(n, calls), "vouchers", "all", sp("")));
      expect(lines(csv)).toHaveLength(n + 1);
      expect(calls.every((c) => c.pageSize === CSV_PAGE)).toBe(true);
      expect(calls.every((c) => c.totals === false)).toBe(true); // an export needs no totals; they cost a scan per page
    }
  });
  it("stops when a page comes back short (no extra call after the last page)", async () => {
    const calls: Req[] = [];
    await collect(csvChunks(fakeAgent(CSV_PAGE + 1, calls), "vouchers", "all", sp("")));
    expect(calls).toHaveLength(2);
  });
  it("a total that is an exact multiple of the page needs no empty extra call", async () => {
    const calls: Req[] = [];
    await collect(csvChunks(fakeAgent(CSV_PAGE * 2, calls), "vouchers", "all", sp("")));
    expect(calls).toHaveLength(2);
  });
  it("has a BOM once, quotes and guards formulas, keeps money as the agent's string", async () => {
    const csv = await collect(csvChunks(fakeAgent(2), "vouchers", "all", sp("")));
    expect(csv.startsWith("\uFEFFVoucher No,")).toBe(true);
    expect(csv.split("\uFEFF")).toHaveLength(2);
    expect(csv).toContain('"P, ""Q"""');
    expect(csv).toContain("'=SUM(1)");
    expect(csv).toContain(",10.50,INR,");
    expect(csv).toContain("2026-01-02");
  });
  it("uses the same q, sort and filters as the table", async () => {
    const calls: Req[] = [];
    await collect(csvChunks(fakeAgent(3, calls), "vouchers", 2, sp("q=x&sort=amount&dir=asc&type=receipt&page=4")));
    expect(calls[0]).toMatchObject({ q: "x", sort: "amount", dir: "asc", voucherType: "Receipt", company: 2, page: 0 });
  });
  it("a failing agent fails before any text is produced", async () => {
    const boom = (async () => { throw new Error("down"); }) as AgentCaller;
    await expect(csvChunks(boom, "vouchers", "all", sp("")).next()).rejects.toThrow("down");
  });

describe("CSV stock", () => {
  const stock = (synced: boolean) => (async () => ({ rows: [{ id: 1, name: "Pipe", base_units: "Nos", closing_balance: "0", closing_rate: "0", closing_value: "0", stock_synced: synced, currency: "INR", company_name: "Co" }], total: 1, page: 0, pageSize: 200, totals: [], sortable: [] })) as never;
  it("leaves stock that was never read blank, and writes a real zero as 0", async () => {
    expect(await collect(csvChunks(stock(false), "stock-items", 1, sp("")))).toContain("Nos,,,,,INR");
    expect(await collect(csvChunks(stock(true), "stock-items", 1, sp("")))).toContain("Nos,,0,0,0,INR");
  });
});

describe("CSV size", () => {
  it("refuses an export larger than the limit before sending any row", async () => {
    const call = (async () => ({ rows: [], total: CSV_ROW_LIMIT + 1, page: 0, pageSize: 200, totals: [], sortable: [] })) as never;
    await expect(collect(csvChunks(call, "ledgers", 1, sp("")))).rejects.toBeInstanceOf(CsvTooLarge);
  });
});

describe("CSV money", () => {
  it("keeps a negative (debit) balance a number, not text with an apostrophe", async () => {
    const call = (async () => ({ rows: [{ id: 1, name: "A", parent: "Sundry Debtors", opening_balance: "-5000.00", closing_balance: "-120.50", currency: "INR", company_name: "Co" }], total: 1, page: 0, pageSize: 200, totals: [], sortable: [] })) as never;
    const csv = await collect(csvChunks(call, "ledgers", 1, sp("")));
    expect(csv).toContain(",-5000.00,-120.50,");
    expect(csv).not.toContain("'-5000.00");
  });
  it("still neutralises a formula in a text cell", async () => {
    const call = (async () => ({ rows: [{ id: 1, name: "=SUM(1)", parent: "", currency: "INR", company_name: "Co" }], total: 1, page: 0, pageSize: 200, totals: [], sortable: [] })) as never;
    expect(await collect(csvChunks(call, "ledgers", 1, sp("")))).toContain("'=SUM(1)");
  });
});
});

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openReader } from "../src/main/query";
import type { ProfitLossResult, QueryApi, RegisterResult } from "../src/main/query/types";
import { KEY, NOW, seed, type Fixture } from "./query-fixture";

let fx: Fixture;
let q: QueryApi & { close(): void };
const FY = { dateFrom: "20260401", dateTo: "20261219" };

const write = (entity: string, records: unknown[]) =>
  fx.store.writeBatch({ company_guid: "g-acme", entity, records, max_alter_id: 10 } as never);
const type = (name: string, parent: string) => ({ name, parent, guid: `vt-${name}`, alter_id: 9 });
const sale = (no: string, voucher_type: string, amount: string, party = "Cust A") => ({
  voucher_number: no, voucher_type, guid: `f-${no}`, alter_id: 9, date: "20261001", party_ledger: party, is_cancelled: false, is_optional: false,
  ledger_entries: [
    { ledger_name: party, is_deemed_positive: true, amount: `-${amount}` },
    { ledger_name: "Sales Local", is_deemed_positive: false, amount },
  ],
});

beforeEach(() => {
  fx = seed();
  q = openReader({ path: fx.path, keyHex: KEY, now: () => NOW });
});
afterEach(() => {
  q.close();
  fx.close();
});

const register = () => q.report({ kind: "sales-register", company: fx.ids.acme, ...FY }) as RegisterResult;
const kpiSales = () => q.kpis({ company: fx.ids.acme }).companies[0]?.sales;
const plSales = () => (q.report({ kind: "profit-loss", company: fx.ids.acme, ...FY }) as ProfitLossResult).statements[0]?.sections.find((s) => s.key === "sales")?.total;
const monthSales = () => q.monthly({ company: fx.ids.acme }).find((m) => m.month === "202610")?.sales;
const numbers = () => register().rows.map((r) => r["voucher_number"]);

describe("which vouchers are sales: one rule everywhere", () => {
  it("a custom type counts through its parent, whatever its name", () => {
    write("voucher_types", [type("Tax Invoice", "Sales")]);
    write("vouchers", [sale("T-1", "Tax Invoice", "250")]);
    expect(numbers()).toContain("T-1");
    expect(kpiSales()).toBe("1650.00");
    expect(monthSales()).toBe("250.00");
    expect(register().totals[0]?.amount).toBe("1650.00");
    expect(plSales()).toBe("1650.00");
    const cust = q.list({ kind: "customers", company: fx.ids.acme }).rows.find((r) => r["name"] === "Cust A");
    expect(cust?.["voucher_count"]).toBe(4); // S-1, S-OLD, S-FUT and T-1: the list has no period
  });

  it("orders are left out by name and by parent", () => {
    write("voucher_types", [type("Sales Booking", "Sales Order")]);
    write("vouchers", [{ ...sale("O-1", "Sales Order", "10"), ledger_entries: [] }, { ...sale("O-2", "Sales Booking", "10"), ledger_entries: [] }]);
    expect(numbers()).not.toContain("O-1");
    expect(numbers()).not.toContain("O-2");
  });

  it("a real sales type with the word order in its name still counts", () => {
    write("voucher_types", [type("Sales - Work Order", "Sales")]);
    write("vouchers", [sale("W-1", "Sales - Work Order", "75")]);
    expect(numbers()).toContain("W-1");
    expect(register().totals[0]?.amount).toBe(kpiSales());
    expect(plSales()).toBe(kpiSales());
  });
});

describe("vouchers that post nothing to the books", () => {
  it.each(["Delivery Note", "Receipt Note", "Rejections In", "Rejections Out", "Material In", "Material Out", "Memorandum", "Reversing Journal", "Sales Order", "Job Work Out Order"])("%s counts nowhere, by name or by parent", (kind) => {
    const before = kpiSales();
    write("voucher_types", [type("Sales Challan", kind), type(kind, kind)]);
    write("vouchers", [sale("N-1", kind, "10000"), sale("N-2", "Sales Challan", "10000")]);
    expect(kpiSales()).toBe(before);
    expect(plSales()).toBe(before);
    expect(register().totals[0]?.amount).toBe(before);
    expect(numbers()).not.toContain("N-2");
  });
  it("a return type under Credit Note still subtracts, and a type Tally tells nothing about goes by its name", () => {
    write("voucher_types", [type("Sales Return", "Credit Note"), type("Sales Export", "")]);
    write("vouchers", [sale("X-1", "Sales Export", "100"), sale("X-2", "Sales Return", "5")]);
    expect(numbers()).toEqual(expect.arrayContaining(["X-1", "X-2"]));
  });
});

describe("credit and debit notes", () => {
  const note = (no: string, ledger: string) => ({ ...sale(no, "Credit Note", "100"), ledger_entries: [
    { ledger_name: ledger, is_deemed_positive: true, amount: "-100" }, { ledger_name: "Cust A", is_deemed_positive: false, amount: "100" }] });
  it("the built-in credit note lowers sales everywhere by the same amount", () => {
    write("vouchers", [note("CN-1", "Sales Local"), note("CN-2", "Bank")]);
    expect(kpiSales()).toBe("1300.00");
    expect(plSales()).toBe("1300.00");
    expect(register().totals[0]?.amount).toBe("1300.00");
    expect(numbers()).toContain("CN-1");
    expect(numbers()).not.toContain("CN-2");
  });
});

describe("customer's ledger link", () => {
  const find = (name: string) => q.list({ kind: "customers", company: fx.ids.acme }).rows.filter((r) => r["name"] === name);

  it("finds the ledger when only the letter case differs", () => {
    write("vouchers", [sale("C-1", "Sales", "5", "CUST C")]);
    expect(find("CUST C")).toHaveLength(1);
    expect(find("CUST C")[0]?.["ledger_id"]).not.toBeNull();
  });

  it("two ledgers that differ only by case never double a party", () => {
    write("ledgers", [{ name: "cust a", guid: "l-dup", alter_id: 9, parent: "Sundry Debtors", is_deemed_positive: true, closing_balance: "-1" }]);
    expect(find("Cust A")).toHaveLength(1);
    expect(find("Cust A")[0]?.["closing_balance"]).toBe("-1000.50");
  });
});

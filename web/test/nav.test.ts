import { describe, expect, it } from "vitest";
import { crumbs, isActiveNav } from "@/lib/nav";

describe("crumbs", () => {
  it("dashboard is only itself", () => expect(crumbs("/")).toEqual([{ label: "Dashboard" }]));
  it("a list is Home > list", () => expect(crumbs("/stock")).toEqual([{ label: "Dashboard", href: "/" }, { label: "Stock items" }]));
  it.each([
    ["/voucher/12", "Vouchers", "/vouchers", "Voucher"],
    ["/ledger/3", "Ledgers", "/ledgers", "Ledger"],
    ["/stock-item/4", "Stock items", "/stock", "Stock item"],
    ["/purchase-order/6", "Purchase orders", "/purchase-orders", "Purchase order"],
  ])("%s names its list and links back to it", (path, label, href, own) =>
    expect(crumbs(path)).toEqual([{ label: "Dashboard", href: "/" }, { label, href }, { label: own }]));
  it("a report is named, under Reports", () => expect(crumbs("/reports/day-book")).toEqual([{ label: "Dashboard", href: "/" }, { label: "Reports", href: "/reports" }, { label: "Day book" }]));
  it("an unknown page or report does not pretend to be another one", () => {
    expect(crumbs("/stocks")).toEqual([{ label: "Dashboard", href: "/" }, { label: "Page not found" }]);
    expect(crumbs("/reports/nope").at(-1)).toEqual({ label: "Page not found" });
  });
});

describe("isActiveNav", () => {
  it("a detail page lights up its list, and only that one", () => {
    const lists = ["/", "/ledgers", "/vouchers", "/stock", "/purchase-orders", "/reports"];
    const lit = (p: string) => lists.filter((h) => isActiveNav(h, p));
    expect(lit("/voucher/12")).toEqual(["/vouchers"]);
    expect(lit("/ledger/3")).toEqual(["/ledgers"]);
    expect(lit("/stock-item/4")).toEqual(["/stock"]);
    expect(lit("/purchase-order/6")).toEqual(["/purchase-orders"]);
    expect(lit("/reports/day-book")).toEqual(["/reports"]);
    expect(lit("/")).toEqual(["/"]);
  });
});

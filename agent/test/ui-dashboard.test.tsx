// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "../src/renderer/dashboard/Dashboard";
import { COMPANIES, DETAILS, HEALTH, LISTS, NOW, fakeApi, kpisFor, listResult, ok } from "./ui-fixtures";

beforeEach(() => {
  window.location.hash = "";
});
afterEach(cleanup);

const show = (api = fakeApi(), hash = "", extra: Partial<Parameters<typeof Dashboard>[0]> = {}) => {
  window.location.hash = hash;
  return { api, ...render(<Dashboard api={api} agent={<div>AGENT PANEL</div>} now={() => NOW} pollMs={0} {...extra} />) };
};

describe("company switcher", () => {
  it("offers All companies and each company, and changes the route", async () => {
    show();
    const sw = (await screen.findByLabelText("Company")) as HTMLSelectElement;
    expect(within(sw).getAllByRole("option").map((o) => o.textContent)).toEqual(["All companies", "Acme Ltd", "Beta Traders", "Gamma Inc", "Delta New"]);
    fireEvent.change(sw, { target: { value: "2" } });
    expect(window.location.hash).toBe("#/c/2/overview");
  });

  it("reads the company from the address", async () => {
    show(fakeApi(), "#/c/3/overview");
    const sw = (await screen.findByLabelText("Company")) as HTMLSelectElement;
    await waitFor(() => expect(sw.value).toBe("3"));
  });

  it("keeps the page when the company changes", async () => {
    show(fakeApi(), "#/c/all/vouchers");
    fireEvent.change(await screen.findByLabelText("Company"), { target: { value: "1" } });
    expect(window.location.hash).toBe("#/c/1/vouchers");
  });
});

describe("overview", () => {
  it("All companies: one block per currency, never a mixed total", async () => {
    const { api } = show();
    const inr = await screen.findByRole("region", { name: "INR totals" });
    const usd = screen.getByRole("region", { name: "USD totals" });
    expect(api.queryKpis).toHaveBeenCalledWith({ company: "all" });
    expect(within(inr).getByTestId("kpi-INR-sales").textContent).toBe("\u20b92.51 L");
    expect(within(usd).getByTestId("kpi-USD-sales").textContent).toBe("USD 2,500,000.00");
    expect(within(inr).getByText(/Acme Ltd, Beta Traders/)).toBeTruthy();
    expect(within(inr).getByText(/not synced yet/i)).toBeTruthy();
    expect(screen.getAllByTestId(/^kpi-.*-sales$/)).toHaveLength(2);
    expect(screen.getByText("FY 2026-27")).toBeTruthy();
  });

  it("lists each company with its own numbers, never-synced as a dash", async () => {
    show();
    const table = await screen.findByRole("table", { name: "By company" });
    const rows = within(table).getAllByRole("row");
    expect(within(rows[1]!).getByText("Acme Ltd")).toBeTruthy();
    expect(within(rows[1]!).getByText("\u20b91,400.00")).toBeTruthy();
    const delta = rows.find((r) => within(r).queryByText("Delta New") !== null)!;
    expect(within(delta).getByText("Not synced yet")).toBeTruthy();
    expect(within(delta).queryByText(/0\.00/)).toBeNull();
  });

  it("a company that never synced shows 'not synced yet', not zeros", async () => {
    show(fakeApi(), "#/c/4/overview");
    expect(await screen.findByText(/has not been synced yet/i)).toBeTruthy();
    expect(screen.queryByTestId("kpi-INR-sales")).toBeNull();
    expect(screen.queryByText(/\u20b90\.00/)).toBeNull();
  });

  it("a single company shows its own cards: sales, purchases, margin, receivable, payable, cash and bank, stock value", async () => {
    show(fakeApi(), "#/c/1/overview");
    await screen.findByTestId("kpi-INR-sales");
    const want: Record<string, string> = { sales: "\u20b91,400.00", purchases: "\u20b9400.00", margin: "\u20b91,000.00", receivable: "\u20b91,500.50", payable: "\u20b9700.25", cashBank: "\u20b94,800.00", stockValue: "\u20b91,334.57" };
    for (const [k, v] of Object.entries(want)) expect(screen.getByTestId(`kpi-INR-${k}`).textContent).toBe(v);
  });

  it("shows the error text when the query fails", async () => {
    const api = fakeApi();
    api.queryKpis.mockResolvedValue({ ok: false, error: "Could not read the data." });
    show(api, "#/c/1/overview");
    expect((await screen.findByRole("alert")).textContent).toContain("Could not read the data.");
  });
});

describe("freshness banner", () => {
  it("ok: up to date with the age of the last sync", async () => {
    show();
    const b = await screen.findByTestId("freshness");
    await waitFor(() => expect(b.textContent).toMatch(/Up to date/));
    expect(b.textContent).toMatch(/2 min ago/);
  });

  it.each([
    ["stale", /out of date/i],
    ["failing", /last sync failed/i],
    ["never", /not synced yet/i],
  ] as const)("%s", async (status, re) => {
    show(fakeApi({ health: { ...HEALTH, status } }));
    await waitFor(() => expect(screen.getByTestId("freshness").textContent).toMatch(re));
  });

  it("polls sync health and reloads data when a sync landed", async () => {
    const api = fakeApi();
    show(api, "#/c/1/overview", { pollMs: 20 });
    await screen.findByTestId("kpi-INR-sales");
    await waitFor(() => expect(api.querySyncHealth.mock.calls.length).toBeGreaterThan(2));
    const before = api.queryKpis.mock.calls.length;
    api.querySyncHealth.mockResolvedValue(ok({ ...HEALTH, companies: HEALTH.companies.map((c) => (c.companyId === 1 ? { ...c, lastSyncAt: "2026-12-19T10:01:00Z" } : c)) }));
    await waitFor(() => expect(api.queryKpis.mock.calls.length).toBeGreaterThan(before));
  });

  it("does not poll while the window is hidden", async () => {
    const api = fakeApi();
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    try {
      show(api, "", { pollMs: 10 });
      await screen.findByLabelText("Company");
      const n = api.querySyncHealth.mock.calls.length;
      await act(async () => {
        await new Promise((r) => setTimeout(r, 80));
      });
      expect(api.querySyncHealth.mock.calls.length).toBe(n);
    } finally {
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    }
  });
});

describe("navigation", () => {
  it("has the eight pages and marks the current one", async () => {
    show(fakeApi(), "#/c/all/ledgers");
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getAllByRole("link").map((a) => a.textContent)).toEqual(["Overview", "Ledgers", "Vouchers", "Stock items", "Purchase orders", "Reports", "Sync health", "Agent"]);
    expect(within(nav).getByRole("link", { name: "Ledgers" }).getAttribute("aria-current")).toBe("page");
    expect(within(nav).getByRole("link", { name: "Vouchers" }).getAttribute("href")).toBe("#/c/all/vouchers");
  });

  it("the Agent page shows the agent panel", async () => {
    show(fakeApi(), "#/c/all/agent");
    expect(await screen.findByText("AGENT PANEL")).toBeTruthy();
  });

  it("follows hash changes", async () => {
    show();
    await screen.findByRole("heading", { name: "Overview" });
    act(() => {
      window.location.hash = "#/c/all/stock-items";
    });
    expect(await screen.findByRole("heading", { name: "Stock items" })).toBeTruthy();
  });
});

describe("list pages", () => {
  it("vouchers: rows with formatted amount and date, link to detail, cancelled marked", async () => {
    const { api } = show(fakeApi(), "#/c/1/vouchers");
    const row = (await screen.findByRole("link", { name: "S-1" })).closest("tr")!;
    expect(row.textContent).toContain("10 May 2026");
    expect(row.textContent).toContain("\u20b91,180.00");
    expect(screen.getByRole("link", { name: "S-1" }).getAttribute("href")).toBe("#/c/1/vouchers/10");
    expect(screen.getByRole("link", { name: "S-3" }).closest("tr")!.textContent).toContain("Cancelled");
    expect(api.queryList).toHaveBeenCalledWith(expect.objectContaining({ kind: "vouchers", company: 1, page: 0 }));
    expect(screen.getByTestId("list-totals").textContent).toContain("\u20b92,360.00");
  });

  it("All companies: shows the company column and keeps a total per currency", async () => {
    const api = fakeApi({ list: (r) => ok(listResult(r.kind, LISTS[r.kind], { totals: [{ currency: "INR", amount: "2360.00" }, { currency: "USD", amount: "10.00" }] })) });
    show(api, "#/c/all/vouchers");
    await screen.findByRole("link", { name: "S-1" });
    expect(screen.getByRole("columnheader", { name: /Company/ })).toBeTruthy();
    const t = screen.getByTestId("list-totals").textContent ?? "";
    expect(t).toContain("\u20b92,360.00");
    expect(t).toContain("USD 10.00");
  });

  it("a single company hides the company column", async () => {
    show(fakeApi(), "#/c/1/vouchers");
    await screen.findByRole("link", { name: "S-1" });
    expect(screen.queryByRole("columnheader", { name: /Company/ })).toBeNull();
  });

  it("search sends q and goes back to page 0", async () => {
    const { api } = show(fakeApi(), "#/c/1/vouchers");
    await screen.findByRole("link", { name: "S-1" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "Cust B" } });
    fireEvent.submit(screen.getByRole("search"));
    await waitFor(() => expect(api.queryList).toHaveBeenLastCalledWith(expect.objectContaining({ q: "Cust B", page: 0 })));
  });

  it("clicking a sortable header sorts, clicking again flips, and a non-sortable header is not a button", async () => {
    const { api } = show(fakeApi(), "#/c/1/vouchers");
    await screen.findByRole("link", { name: "S-1" });
    fireEvent.click(screen.getByRole("button", { name: "Amount" }));
    await waitFor(() => expect(api.queryList).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "amount", dir: "asc" })));
    fireEvent.click(screen.getByRole("button", { name: /Amount/ }));
    await waitFor(() => expect(api.queryList).toHaveBeenLastCalledWith(expect.objectContaining({ sort: "amount", dir: "desc" })));
    expect(screen.getByRole("columnheader", { name: /Amount/ }).getAttribute("aria-sort")).toBe("descending");
    expect(screen.queryByRole("button", { name: "Narration" })).toBeNull();
  });

  it("pages forward and back and shows the range", async () => {
    const many = Array.from({ length: 50 }, (_, i) => LISTS.vouchers[0] && { ...LISTS.vouchers[0], id: 100 + i, voucher_number: `V-${i}` });
    const api = fakeApi({ list: (r) => ok(listResult("vouchers", many as never, { total: 120, page: r.page ?? 0, totals: [] })) });
    show(api, "#/c/1/vouchers");
    await screen.findByRole("link", { name: "V-0" });
    expect(screen.getByText("1\u201350 of 120")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(api.queryList).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 })));
    await screen.findByText("51\u2013100 of 120");
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByText("101\u2013120 of 120");
    expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("empty result shows a plain message; an empty search says no matches", async () => {
    const api = fakeApi({ list: (r) => ok(listResult(r.kind, [], { total: 0, totals: [] })) });
    show(api, "#/c/1/ledgers");
    expect(await screen.findByText("Nothing here yet.")).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "zzz" } });
    fireEvent.submit(screen.getByRole("search"));
    expect(await screen.findByText("No rows match your search.")).toBeTruthy();
  });

  it("shows the error and no table when the query is refused", async () => {
    const api = fakeApi({ list: () => ({ ok: false, error: "search text is too long" }) });
    show(api, "#/c/1/ledgers");
    expect((await screen.findByRole("alert")).textContent).toContain("search text is too long");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("ledgers: shows balance with sign and no Dr/Cr label", async () => {
    show(fakeApi(), "#/c/1/ledgers");
    const row = (await screen.findByRole("link", { name: "Supp A" })).closest("tr")!;
    expect(row.textContent).toContain("-\u20b9300.00");
    expect(row.textContent).not.toMatch(/\b(Dr|Cr)\b/);
  });

  it("stock items: quantity trimmed, value 2 decimals", async () => {
    show(fakeApi(), "#/c/1/stock-items");
    const row = (await screen.findByRole("link", { name: "Widget" })).closest("tr")!;
    expect(row.textContent).toContain("50 Nos");
    expect(row.textContent).toContain("\u20b91,234.57");
  });

  it("purchase orders: pending quantity and amount", async () => {
    show(fakeApi(), "#/c/1/purchase-orders");
    const row = (await screen.findByRole("link", { name: "PO-1" })).closest("tr")!;
    expect(row.textContent).toContain("\u20b95,000.00");
    expect(row.textContent).toContain("1 Aug 2026");
    expect(within(row).getByText("6")).toBeTruthy();
  });

  it("keeps the search when going to a detail and back", async () => {
    show(fakeApi(), "#/c/1/vouchers");
    await screen.findByRole("link", { name: "S-1" });
    fireEvent.change(screen.getByRole("searchbox", { name: "Search" }), { target: { value: "S-1" } });
    fireEvent.submit(screen.getByRole("search"));
    await waitFor(() => expect((screen.getByRole("searchbox", { name: "Search" }) as HTMLInputElement).value).toBe("S-1"));
    act(() => {
      window.location.hash = "#/c/1/vouchers/10";
    });
    await screen.findByRole("heading", { name: /Voucher S-1/ });
    act(() => {
      window.location.hash = "#/c/1/vouchers";
    });
    await waitFor(() => expect((screen.getByRole("searchbox", { name: "Search" }) as HTMLInputElement).value).toBe("S-1"));
  });

  it("reloads the list when new data lands", async () => {
    const api = fakeApi();
    show(api, "#/c/1/vouchers", { pollMs: 20 });
    await screen.findByRole("link", { name: "S-1" });
    const before = api.queryList.mock.calls.length;
    api.querySyncHealth.mockResolvedValue(ok({ ...HEALTH, companies: HEALTH.companies.map((c) => (c.companyId === 1 ? { ...c, lastSyncAt: "2026-12-19T10:01:00Z" } : c)) }));
    await waitFor(() => expect(api.queryList.mock.calls.length).toBeGreaterThan(before));
  });
});

describe("detail pages", () => {
  it("voucher: ledger legs, balance, stock lines, GST", async () => {
    const { api } = show(fakeApi(), "#/c/1/vouchers/10");
    expect(await screen.findByRole("heading", { name: /Voucher S-1/ })).toBeTruthy();
    expect(api.queryDetail).toHaveBeenCalledWith({ kind: "voucher", company: 1, id: 10 });
    const legs = screen.getByRole("table", { name: "Ledger entries" });
    expect(within(legs).getByText("Sales Local")).toBeTruthy();
    expect(within(legs).getAllByText("\u20b91,180.00").length).toBeGreaterThan(0);
    expect(screen.getByTestId("voucher-balance").textContent).toMatch(/Balanced/);
    expect(within(screen.getByRole("table", { name: "Stock entries" })).getByText("Widget")).toBeTruthy();
    const gst = screen.getByRole("table", { name: "GST" });
    expect(within(gst).getByText("8471")).toBeTruthy();
    expect(within(gst).getAllByText("\u20b990.00")).toHaveLength(2);
  });

  it("voucher: an unbalanced voucher says so with the difference", async () => {
    const d = { ...DETAILS.voucher!, balance: { debit: "100.00", credit: "90.00", difference: "10.00", balanced: false } };
    show(fakeApi({ detail: () => ok(d) }), "#/c/1/vouchers/10");
    await waitFor(() => expect(screen.getByTestId("voucher-balance").textContent).toMatch(/Not balanced.*\u20b910\.00/));
  });

  it("ledger: details and recent vouchers with the total count", async () => {
    show(fakeApi(), "#/c/1/ledgers/1");
    expect(await screen.findByRole("heading", { name: /Cust A/ })).toBeTruthy();
    expect(screen.getByText("27AAAAA0000A1Z5")).toBeTruthy();
    expect(screen.getByText(/3 vouchers/)).toBeTruthy();
    const link = screen.getByRole("link", { name: "S-1" });
    expect(link.getAttribute("href")).toBe("#/c/1/vouchers/10");
  });

  it("stock item: details and recent vouchers", async () => {
    show(fakeApi(), "#/c/1/stock-items/1");
    expect(await screen.findByRole("heading", { name: /Widget/ })).toBeTruthy();
    expect(screen.getByText("8471")).toBeTruthy();
    expect(screen.getByRole("link", { name: "S-1" })).toBeTruthy();
  });

  it("purchase order: items with pending quantity", async () => {
    show(fakeApi(), "#/c/1/purchase-orders/7");
    expect(await screen.findByRole("heading", { name: /Purchase order PO-1/ })).toBeTruthy();
    const items = screen.getByRole("table", { name: "Items" });
    expect(within(items).getByText("Widget")).toBeTruthy();
    expect(within(items).getByText("\u20b95,000.00")).toBeTruthy();
  });

  it("not found shows a plain message and a way back", async () => {
    show(fakeApi({ detail: () => ok(null) }), "#/c/1/vouchers/999");
    expect(await screen.findByText(/could not be found/i)).toBeTruthy();
    expect(screen.getByRole("link", { name: /Back to vouchers/ }).getAttribute("href")).toBe("#/c/1/vouchers");
  });
});

describe("sync health page", () => {
  it("per company: status, entity checkpoints, row counts, last sync", async () => {
    show(fakeApi(), "#/c/all/sync");
    const acme = await screen.findByRole("region", { name: "Acme Ltd" });
    expect(within(acme).getByTestId("sync-status").textContent).toBe("Up to date");
    expect(within(acme).getByTestId("last-sync").textContent).toMatch(/2 min ago/);
    const ent = within(acme).getByRole("table", { name: "Entities" });
    expect(within(ent).getByText("vouchers")).toBeTruthy();
    expect(within(ent).getByText("340")).toBeTruthy();
    expect(within(acme).getByText("ledgers: 11")).toBeTruthy();
    const delta = screen.getByRole("region", { name: "Delta New" });
    expect(within(delta).getByText(/not synced yet/i)).toBeTruthy();
  });

  it("a single company shows only that company", async () => {
    show(fakeApi(), "#/c/4/sync");
    await screen.findByRole("region", { name: "Delta New" });
    expect(screen.queryByRole("region", { name: "Acme Ltd" })).toBeNull();
  });

  it("lists recent errors with the company name", async () => {
    const h = { ...HEALTH, status: "failing" as const, recentErrors: [{ companyId: 1, entity: "vouchers", at: "2026-12-19T09:30:00Z", message: "Tally did not answer" }] };
    show(fakeApi({ health: h }), "#/c/all/sync");
    const errs = await screen.findByRole("table", { name: "Recent errors" });
    expect(within(errs).getByText("Tally did not answer")).toBeTruthy();
    expect(within(errs).getByText("Acme Ltd")).toBeTruthy();
  });

  it("says so when there are no errors", async () => {
    show(fakeApi(), "#/c/all/sync");
    expect(await screen.findByText("No errors.")).toBeTruthy();
  });
});

describe("read-only and local", () => {
  it("only uses the five query methods and offers no write button", async () => {
    const api = fakeApi();
    show(api, "#/c/1/vouchers");
    await screen.findByRole("link", { name: "S-1" });
    for (const b of screen.getAllByRole("button")) expect(b.getAttribute("aria-label") ?? b.textContent ?? "").toMatch(/^(Previous|Next|Search|Date|Voucher no|Type|Party|Amount|Open navigation|Close navigation|Switch to (dark|light))$/);
    expect(Object.keys(api).sort()).toEqual(["queryCompanies", "queryDetail", "queryKpis", "queryList", "querySyncHealth"]);
  });

  it("has no currency setting", async () => {
    show(fakeApi(), "#/c/1/overview");
    await screen.findByTestId("kpi-INR-sales");
    expect(screen.queryByText(/set currency/i)).toBeNull();
    expect(document.querySelector("form select, [name=currency]")).toBeNull();
  });

  it("kpis for scope helper stays in step with the fixture", () => {
    expect(kpisFor(1).groups).toHaveLength(1);
    expect(COMPANIES).toHaveLength(4);
  });
});

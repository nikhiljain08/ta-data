import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { ChooseView, ConfirmView, ErrorsView, ResultView, type Preview, type Run } from "@/components/import/import-views";
import { crumbs, isActiveNav } from "@/lib/nav";

const noop = () => undefined;
const item = { key: "v1", kind: "voucher" as const, status: "new" as const, reason: "", unknown: false, label: "Sales S-1", date: "20261201", party: "ABC Traders", amount: 118000, lines: [] };
const view: Preview = { id: "p", company: "Demo", file: "a.xlsx", debit: 118000, credit: 118000, errors: [], canSend: 2, ledgers: 1,
  items: [{ ...item, key: "l1", kind: "ledger", label: "New Party", group: "Sundry Debtors", opening: -5000 }, item] };

describe("import", () => {
  it("is a page of the portal", () => {
    expect(crumbs("/import").at(-1)).toEqual({ label: "Import" });
    expect(isActiveNav("/import", "/import")).toBe(true);
  });
  it("choose: sample and template come from the agent", () => {
    const m = html(<ChooseView companies={["Demo"]} company="Demo" setCompany={noop} onFile={noop} busy={false} />);
    expect(m).toContain('href="/api/import/sample"');
    expect(m).toContain('href="/api/import/template"');
  });
  it("confirm: shows new ledgers, entry count, and keeps Send off until the name is typed", () => {
    const m = html(<ConfirmView view={view} anyway={[]} toggle={noop} resolve={noop} back={noop} send={noop} busy={false} />);
    expect(m).toContain("New Party");
    expect(m).toContain("50.00 Dr");
    expect(m).toContain("₹1,180.00");
    expect(m).toMatch(/<button[^>]*disabled=""[^>]*>(?:(?!<\/button>).)*Send 2 entries/);
  });
  it("errors list the cell; an unknown entry asks Yes or No", () => {
    expect(html(<ErrorsView view={{ ...view, errors: [{ cell: "D2", message: "Bad" }] }} back={noop} />)).toContain("D2");
    const run: Run = { running: false, total: 1, done: 1, counts: { unknown: 1 }, recent: [], problems: [{ key: "k", label: "Sales S-1", row: "Vouchers 2", outcome: "unknown", reason: "", open: true }] };
    const m = html(<ResultView run={run} resolve={noop} back={noop} />);
    expect(m).toContain("Yes, it is there");
    expect(m).toContain("No, it is not");
  });
});

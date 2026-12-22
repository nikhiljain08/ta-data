// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// Like the real router: the address changes only after the event handler is done, so two replaces in one handler both start from the old one.
let last = "";
vi.mock("next/navigation", () => ({
  usePathname: () => "/reports/x",
  useSearchParams: () => new URLSearchParams(window.location.search),
  useRouter: () => ({ replace: (u: string) => { last = u; } }),
}));
vi.mock("@/contexts/company-context", () => ({ useCompanyContext: () => ({ companyName: "Acme", setCompanyName: () => {} }) }));
vi.mock("@/hooks/use-tally-data", async (orig) => ({ ...(await orig<object>()), useCompanies: () => ({ data: [{ id: 1, name: "Acme", hasData: false }, { id: 2, name: "Beta", hasData: false }], isLoading: false }) }));

import { ReportView } from "@/components/reports/report-view";

const show = (slug: "profit-loss" | "outstanding", query = "") => {
  window.history.replaceState(null, "", `/reports/x${query}`);
  render(<QueryClientProvider client={new QueryClient()}><ReportView slug={slug} /></QueryClientProvider>);
};
beforeEach(() => { last = ""; });
afterEach(cleanup);

describe("report pickers reach the address", () => {
  it("period: chosen, and old custom dates and page dropped", () => {
    show("profit-loss", "?period=custom&from=20260401&to=20260430&page=2");
    fireEvent.change(screen.getByLabelText("Period"), { target: { value: "last-fy" } });
    expect(last).toBe("/reports/x?period=last-fy");
  });
  it("custom dates", () => {
    show("profit-loss", "?period=custom");
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-04-01" } });
    expect(last).toBe("/reports/x?period=custom&from=20260401");
  });
  it("all companies", () => {
    show("profit-loss");
    fireEvent.change(screen.getByLabelText("Companies"), { target: { value: "all" } });
    expect(last).toBe("/reports/x?scope=all");
  });
  it("payable", () => {
    show("outstanding");
    fireEvent.click(screen.getByRole("button", { name: "Payable" }));
    expect(last).toBe("/reports/x?side=payable");
  });
});

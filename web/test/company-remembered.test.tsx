// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, it, vi } from "vitest";

let names: string[] = [];
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
vi.mock("@/hooks/use-tally-data", () => ({ useCompanies: () => ({ data: names.map((name, id) => ({ id: String(id), name, initials: name[0], hasData: true, lastSync: "now" })) }) }));

import { CompanySwitcher } from "@/components/shell/company-switcher";
import { CompanyProvider, useCompanyContext } from "@/contexts/company-context";

function Probe() {
  const { companyName, pickCompany } = useCompanyContext();
  return <button onClick={() => pickCompany("Beta")}>shown {companyName}</button>;
}
const open = () => { cleanup(); render(<CompanyProvider><CompanySwitcher /><Probe /></CompanyProvider>); };
const shown = (name: string) => { screen.getByText(`shown ${name}`); screen.getByLabelText(`Company: ${name}. Switch company`); };

beforeEach(() => { localStorage.clear(); names = ["Acme", "Beta"]; });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe("the picked company", () => {
  it("is the first one until the user picks", () => { open(); shown("Acme"); });
  it("is still picked after a reload", () => {
    open();
    fireEvent.click(screen.getByText("shown Acme"));
    shown("Beta");
    open();
    shown("Beta");
  });
  it("comes back after it was missing for a while", () => {
    open();
    fireEvent.click(screen.getByText("shown Acme"));
    names = ["Acme"];
    open();
    shown("Acme");
    names = ["Acme", "Beta"];
    open();
    shown("Beta");
  });
  it("still switches when the browser blocks storage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
    open();
    fireEvent.click(screen.getByText("shown Acme"));
    shown("Beta");
  });
});

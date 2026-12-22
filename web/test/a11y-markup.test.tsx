import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { CompanyCard } from "@/components/company-card";
import { isTyping, PaletteBody, paletteItems } from "@/components/command-palette";
import { BannerView } from "@/components/shell-status";
import type { CompanyKpis } from "@/lib/kpi-types";

const src = fileURLToPath(new URL("../src", import.meta.url));
const files = (readdirSync(src, { recursive: true }) as string[]).filter((f) => f.endsWith(".tsx"));

it("every table header cell in the site says it heads a column", () => {
  const bad = files.filter((f) => /<th(?=[\s>])(?![^>]*scope=)/.test(readFileSync(`${src}/${f}`, "utf8")));
  expect(bad).toEqual([]);
});

describe("command palette", () => {
  const body = (q: string, i = 0) => html(<PaletteBody query={q} index={i} onQuery={() => {}} onIndex={() => {}} onPick={() => {}} />);
  it("is a labelled combobox that points at the selected option", () => {
    const out = body("", 1);
    expect(out).toContain('role="combobox"');
    expect(out).toContain('aria-activedescendant="palette-analytics"');
    expect(out.match(/aria-selected="true"/g)).toHaveLength(1);
  });
  it("offers a search of vouchers and ledgers for the typed words, safely encoded", () => {
    const hrefs = paletteItems(" S/77&x ").map((i) => i.href);
    expect(hrefs).toContain("/vouchers?q=S%2F77%26x");
    expect(hrefs).toContain("/ledgers?q=S%2F77%26x");
  });
  it("every entry leads somewhere", () => {
    for (const i of paletteItems("")) expect(i.href).toMatch(/^\//);
  });
  it('"/" stays a normal key while typing in a field', () => {
    expect(isTyping({ tagName: "INPUT" })).toBe(true);
    expect(isTyping({ tagName: "DIV", isContentEditable: true })).toBe(true);
    expect(isTyping({ tagName: "BODY" })).toBe(false);
    expect(isTyping(null)).toBe(false);
  });
});

it("the status banner is still a link to a screen reader", () => {
  const out = html(<BannerView state="tally-off" />);
  expect(out).toContain('href="/sync"');
  expect(out).not.toContain('role="status"');
});

describe("CompanyCard", () => {
  const co = { id: "1", name: "Acme (mock)", initials: "AC", color: "#000", lastSync: "20 Dec 2026", hasData: true, booksFrom: "20240401" };
  const k = { companyId: 1, name: "Acme (mock)", currency: "INR", sales: "150000.00", purchases: "0.00", receivable: "10.00", payable: "0.00" } as CompanyKpis;
  it("shows the agent's real figures and which company is on", () => {
    const out = html(<CompanyCard company={co} kpis={k} active onSelect={() => {}} />);
    expect(out).toContain("₹1.5 lakh");
    expect(out).toContain('aria-pressed="true"');
  });
  it("a company never synced shows no zeros", () => {
    const out = html(<CompanyCard company={{ ...co, hasData: false }} kpis={k} active={false} onSelect={() => {}} />);
    expect(out).toContain("Not synced yet");
    expect(out).not.toContain("₹");
  });
  it("another currency is never shown with a rupee sign", () => {
    expect(html(<CompanyCard company={co} kpis={{ ...k, currency: "USD" }} active={false} onSelect={() => {}} />)).not.toContain("₹");
  });
});

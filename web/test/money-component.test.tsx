import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { Money } from "@/components/ui/money";
import { DateText } from "@/components/ui/date-text";

describe("Money", () => {
  it("renders modes", () => {
    expect(html(<Money value="120000" />)).toContain("₹1,20,000.00");
    expect(html(<Money value="12345678" mode="compact" />)).toContain("₹1.23 crore");
    expect(html(<Money value="-120000" mode="drcr" />)).toContain("1,20,000.00 Dr");
  });
  it("hasData false is not zero", () => {
    const out = html(<Money value="0" hasData={false} />);
    expect(out).toContain("Not available yet");
    expect(out).not.toContain("0.00");
  });
});

describe("DateText", () => {
  it("valid date has time tag", () => {
    const out = html(<DateText value="20260401" />);
    expect(out).toContain('dateTime="2026-04-01"');
    expect(out).toContain("01 Apr 2026");
  });
  it("invalid is dash", () => {
    expect(html(<DateText value="00000000" />)).toContain("—");
  });
});

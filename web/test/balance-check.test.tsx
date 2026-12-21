import { describe, expect, it } from "vitest";
import { renderToStaticMarkup as html } from "react-dom/server";
import { BalanceCheck } from "@/components/balance-check";

describe("BalanceCheck", () => {
  it("balanced", () => {
    const out = html(<BalanceCheck balance={{ debit: "1180.00", credit: "1180.00", difference: "0.00", balanced: true }} />);
    expect(out).toContain("Debit equals credit");
    expect(out).toContain("₹1,180.00");
    expect(out).not.toContain('role="alert"');
  });
  it("unbalanced", () => {
    const out = html(<BalanceCheck balance={{ debit: "1180.00", credit: "1000.00", difference: "180.00", balanced: false }} />);
    expect(out).toContain("Debit and credit differ by");
    expect(out).toContain("₹180.00");
    expect(out).toContain('role="alert"');
  });
});

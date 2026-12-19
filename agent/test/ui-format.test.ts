import { describe, expect, it } from "vitest";
import { formatAgo, formatDate, formatMoney, formatQty, groupIndian } from "../src/renderer/dashboard/format";

describe("groupIndian", () => {
  it("groups the last three digits then pairs", () => {
    expect(groupIndian("0")).toBe("0");
    expect(groupIndian("999")).toBe("999");
    expect(groupIndian("1000")).toBe("1,000");
    expect(groupIndian("123456")).toBe("1,23,456");
    expect(groupIndian("12345678")).toBe("1,23,45,678");
    expect(groupIndian("1234567890123")).toBe("12,34,56,78,90,123");
  });
});

describe("formatMoney INR", () => {
  it("uses lakh/crore grouping and 2 decimals", () => {
    expect(formatMoney("1234.50", "INR")).toBe("\u20b91,234.50");
    expect(formatMoney("123456.7", "INR")).toBe("\u20b91,23,456.70");
    expect(formatMoney("12345678.00", "INR")).toBe("\u20b91,23,45,678.00");
  });
  it("keeps negatives and rounds 4 decimals half away from zero", () => {
    expect(formatMoney("-1234.5678", "INR")).toBe("-\u20b91,234.57");
    expect(formatMoney("0.0049", "INR")).toBe("\u20b90.00");
    expect(formatMoney("-0.0050", "INR")).toBe("-\u20b90.01");
    expect(formatMoney("-0.0001", "INR")).toBe("\u20b90.00");
  });
  it("is exact beyond 2^53 (no floats)", () => {
    expect(formatMoney("90071992547409930.25", "INR")).toBe("\u20b990,07,19,92,54,74,09,930.25");
  });
  it("compact form: lakh and crore", () => {
    expect(formatMoney("1400", "INR", { compact: true })).toBe("\u20b91,400.00");
    expect(formatMoney("250000", "INR", { compact: true })).toBe("\u20b92.50 L");
    expect(formatMoney("-12345678", "INR", { compact: true })).toBe("-\u20b91.23 Cr");
    expect(formatMoney("99999999.99", "INR", { compact: true })).toBe("\u20b910.00 Cr");
  });
});

describe("formatMoney other currencies", () => {
  it("uses the code and western grouping", () => {
    expect(formatMoney("1234567.5", "USD")).toBe("USD 1,234,567.50");
    expect(formatMoney("-12.3", "USD")).toBe("-USD 12.30");
  });
  it("compact is not applied to other currencies", () => {
    expect(formatMoney("2500000", "USD", { compact: true })).toBe("USD 2,500,000.00");
  });
});

describe("formatQty", () => {
  it("trims useless zeros and groups", () => {
    expect(formatQty("50.00")).toBe("50");
    expect(formatQty("1234567.5000")).toBe("12,34,567.5");
    expect(formatQty("24.6914")).toBe("24.6914");
    expect(formatQty("-3.10")).toBe("-3.1");
  });
});

describe("formatDate", () => {
  it("turns YYYYMMDD into a readable date", () => {
    expect(formatDate("20260510")).toBe("10 May 2026");
    expect(formatDate("20261231")).toBe("31 Dec 2026");
  });
  it("shows a dash for empty or bad values", () => {
    expect(formatDate(null)).toBe("\u2013");
    expect(formatDate("")).toBe("\u2013");
    expect(formatDate("2026-05-10")).toBe("2026-05-10");
  });
});

describe("formatAgo", () => {
  const now = new Date("2026-12-19T10:00:00Z");
  it("is plain English", () => {
    expect(formatAgo(null, now)).toBe("not synced yet");
    expect(formatAgo("2026-12-19T09:59:40Z", now)).toBe("just now");
    expect(formatAgo("2026-12-19T09:55:00Z", now)).toBe("5 min ago");
    expect(formatAgo("2026-12-19T07:00:00Z", now)).toBe("3 h ago");
    expect(formatAgo("2026-12-16T10:00:00Z", now)).toBe("3 d ago");
  });
  it("does not go negative if the clock is behind", () => {
    expect(formatAgo("2026-12-19T10:05:00Z", now)).toBe("just now");
  });
  it("returns the raw text for an unparseable stamp", () => {
    expect(formatAgo("garbage", now)).toBe("garbage");
  });
});

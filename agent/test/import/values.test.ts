import { expect, test } from "vitest";
import { escapeXml, money, norm, toDate, toPaise } from "../../src/import/values";

test("money is read as exact paise", () => {
  expect(toPaise("1,180.00")).toBe(118000);
  expect(toPaise("4,82,350.5")).toBe(48235050);
  expect(toPaise(0.1 + 0.2)).toBe(30);
  expect(toPaise("1.005")).toBeNull();
  expect(toPaise(1.005)).toBeNull();
  expect(toPaise("abc")).toBeNull();
  expect(toPaise("")).toBeNull();
});
test("dates are day-month-year", () => {
  expect(toDate("01-12-2026")).toBe("20261201");
  expect(toDate("1/12/2026")).toBe("20261201");
  expect(toDate(new Date(Date.UTC(2026, 11, 1)))).toBe("20261201");
  expect(toDate(46357)).toBe("20261201");
  expect(toDate("31-02-2026")).toBeNull();
  expect(toDate("2026-12-01")).toBeNull();
});
test("text helpers", () => {
  expect(money(-118000)).toBe("-1180.00");
  expect(money(5)).toBe("0.05");
  expect(norm("  ABC   Traders ")).toBe("abc traders");
  expect(escapeXml(`A&B <"'>`)).toBe("A&amp;B &lt;&quot;&apos;&gt;");
  expect(escapeXml("a\u0001b")).toBe("ab");
});

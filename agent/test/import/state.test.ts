import { afterEach, expect, test } from "vitest";
import { listCompanies, readState } from "../../src/import/state";
import { TallyNoReply, TallyOff, importClient } from "../../src/import/client";
import { startFakeTally, type FakeOptions } from "./fake-tally";

let close: (() => Promise<void>) | undefined;
afterEach(async () => { await close?.(); close = undefined; });
async function fake(o: FakeOptions = {}) {
  const f = await startFakeTally(o);
  close = f.close;
  return { f, t: importClient(f.port, 500) };
}

test("refused port is TallyOff", async () => {
  const { f, t } = await fake();
  await f.close();
  close = undefined;
  await expect(listCompanies(t)).rejects.toBeInstanceOf(TallyOff);
});
test("no answer is TallyNoReply", async () => {
  const { t } = await fake({ hangExports: true });
  await expect(listCompanies(t)).rejects.toBeInstanceOf(TallyNoReply);
});
test("reads companies, groups, aliases, numbering and vouchers, only with Export and no balances", async () => {
  const { f, t } = await fake({
    companies: ["Demo & Co"], ledgers: [{ name: "Cash" }, { name: "ABC Traders", aliases: ["ABC"] }],
    voucherTypes: [{ name: "Sales", automatic: true }],
    vouchers: [{ date: "20261201", type: "Sales", number: "7", party: "ABC", paise: 118000 }],
  });
  expect(await listCompanies(t)).toEqual(["Demo & Co"]);
  const s = await readState(t, "Demo & Co", "20260401", "20270331");
  expect(s.groups).toContain("Duties & Taxes");
  expect(s.ledgerNames).toEqual(expect.arrayContaining(["Cash", "ABC Traders", "ABC"]));
  expect(s.voucherTypes).toEqual([{ name: "Sales", automatic: true }]);
  expect(s.vouchers).toEqual([{ date: "20261201", type: "Sales", number: "7", reference: "", party: "ABC", paise: 118000 }]);
  for (const x of f.requests) {
    expect(x).toContain("<TALLYREQUEST>Export</TALLYREQUEST>");
    expect(x).not.toMatch(/Balance/i);
  }
});
test("company not open gives Tally's message", async () => {
  const { t } = await fake();
  await expect(readState(t, "Other", "20260401", "20270331")).rejects.toThrow("SVCurrentCompany");
});

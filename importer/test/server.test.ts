import { mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterEach, expect, test } from "vitest";
import { openRunLog } from "../src/runlog";
import { startServer } from "../src/server";
import { tallyClient } from "../src/tally";
import { startFakeTally, type FakeOptions } from "./fake-tally";
import { book, sale } from "./helpers";

const closers: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of closers.splice(0)) await c(); });

async function setup(o: FakeOptions = {}) {
  const fake = await startFakeTally({ ledgers: ["Cash", "ABC Traders", "Sales", "CGST", "SGST"].map((name) => ({ name })), ...o });
  const dir = mkdtempSync(join(tmpdir(), "imp-"));
  writeFileSync(join(dir, "page.html"), '<meta name="token" content="__TOKEN__">');
  const s = await startServer({ tally: tallyClient(fake.port, 500), log: openRunLog(join(dir, "run.jsonl")), port: 0, page: join(dir, "page.html") });
  closers.push(s.close, fake.close);
  const token = /content="([0-9a-f]{64})"/.exec(await (await fetch(s.url)).text())![1]!;
  const post = (path: string, body?: Buffer | object, headers: Record<string, string> = { "x-token": token }) =>
    fetch(s.url + path, { method: "POST", headers, body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body ?? {}) });
  const check = async (rows = sale(), ledgers: unknown[][] = []) => {
    const res = await post("api/check?company=Demo&file=a.xlsx", await book(ledgers, rows));
    go = { ...go, id: ((await res.clone().json()) as any).id };
    return res;
  };
  const finish = async () => {
    for (;;) {
      const r = await (await fetch(s.url + "api/run")).json() as any;
      if (!r.running) return r;
      await new Promise((ok) => setTimeout(ok, 20));
    }
  };
  const imports = () => fake.requests.filter((x) => x.includes("Import Data")).length;
  return { s, fake, token, post, check, finish, imports };
}
let go = { id: "", confirm: "Demo", sendAnyway: [] };

test("wrong Host is refused, POST needs the token, no CORS", async () => {
  const t = await setup();
  const status = await new Promise<number>((ok) => request(t.s.url, { headers: { host: "evil.example" } }, (r) => ok(r.statusCode!)).end());
  expect(status).toBe(403);
  expect((await t.post("api/send", go, {})).status).toBe(403);
  expect((await fetch(t.s.url + "api/status")).headers.get("access-control-allow-origin")).toBeNull();
});
test("status, sample and template", async () => {
  const t = await setup();
  expect(await (await fetch(t.s.url + "api/status")).json()).toEqual({ tally: true, companies: ["Demo"], running: false });
  for (const p of ["api/sample", "api/template"]) {
    const r = await fetch(t.s.url + p);
    expect(r.headers.get("content-type")).toContain("spreadsheetml");
    await new ExcelJS.Workbook().xlsx.load((await r.arrayBuffer()) as never);
  }
});
test("status when Tally is off", async () => {
  const t = await setup();
  await t.fake.close();
  expect(await (await fetch(t.s.url + "api/status")).json()).toMatchObject({ tally: false });
});
test("file over 5 MB is refused", async () => {
  const t = await setup();
  expect((await t.post("api/check?company=Demo&file=a.xlsx", Buffer.alloc(5 * 1024 * 1024 + 1))).status).toBe(413);
});
test("full run: view, send, result file, and no second send", async () => {
  const t = await setup();
  const view = await (await t.check()).json() as any;
  expect(view).toMatchObject({ company: "Demo", file: "a.xlsx", errors: [], canSend: 1, ledgers: 0, debit: 118000, credit: 118000 });
  expect(view.items[0]).toMatchObject({ label: "Sales S-1", party: "ABC Traders", amount: 118000, status: "new", lines: [{ ledger: "ABC Traders", paise: 118000, debit: true }, {}, {}, {}] });
  expect((await t.post("api/send", { ...go, confirm: "demo" })).status).toBe(400);
  expect((await t.post("api/send", go)).status).toBe(202);
  expect(await t.finish()).toMatchObject({ total: 1, counts: { created: 1 } });
  expect((await t.post("api/send", go)).status).toBe(409);
  expect((await fetch(t.s.url + "api/result.xlsx")).status).toBe(200);
  expect(t.imports()).toBe(1);
});
test("errors block sending and can be downloaded", async () => {
  const t = await setup();
  const view = await (await t.check([["V1", "01-12-2026", "Sales", "1", "Nobody", 1, ""], ["V1", "", "", "", "Sales", "", 1]])).json() as any;
  expect(view.errors[0]).toMatchObject({ cell: "Vouchers E2" });
  expect((await t.post("api/send", go)).status).toBe(400);
  expect((await fetch(t.s.url + "api/problems.xlsx")).status).toBe(200);
  expect(t.imports()).toBe(0);
});
test("two clicks give one run", async () => {
  const t = await setup();
  await t.check();
  const [a, b] = await Promise.all([t.post("api/send", go), t.post("api/send", go)]);
  expect([a.status, b.status].sort()).toEqual([202, 409]);
  await t.finish();
  expect(t.imports()).toBe(1);
});
test("Tally changed or company closed after preview: nothing is sent", async () => {
  const t = await setup();
  await t.check();
  t.fake.options.vouchers = [{ date: "20261201", type: "Sales", number: "S-1", party: "ABC Traders", paise: 1 }];
  expect((await t.post("api/send", go)).status).toBe(409);
  t.fake.options.vouchers = [];
  t.fake.options.companies = ["Another"];
  expect((await t.post("api/send", go)).status).toBe(409);
  expect(t.imports()).toBe(0);
});
test("unknown entry is blocked until resolved", async () => {
  let hang = true;
  const t = await setup({ onImport: () => (hang ? "hang" : "<RESPONSE><CREATED>1</CREATED></RESPONSE>") });
  await t.check();
  await t.post("api/send", go);
  const run = await t.finish();
  expect(run.counts).toEqual({ unknown: 1 });
  const key = run.problems[0].key;
  hang = false;
  let view = await (await t.check()).json() as any;
  expect(view).toMatchObject({ canSend: 0, items: [{ status: "skip", unknown: true }] });
  view = await (await t.post("api/resolve", { key, inTally: false })).json();
  const again = await (await t.check()).json() as any;
  expect(again.canSend).toBe(1);
});

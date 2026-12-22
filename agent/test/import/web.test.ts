import { mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import ExcelJS from "exceljs";
import { afterEach, expect, test } from "vitest";
import { openRunLog } from "../../src/import/runlog";
import { createImportApi } from "../../src/import/api";
import { startWebServer } from "../../src/main/web/server";
import { importClient } from "../../src/import/client";
import { startFakeTally, type FakeOptions } from "./fake-tally";
import { book, sale } from "./helpers";

const closers: (() => Promise<void>)[] = [];
afterEach(async () => { for (const c of closers.splice(0)) await c(); });

const SECRET = "s".repeat(64);
/** The real website server with the import behind it. */
async function start(importer: ReturnType<typeof createImportApi>) {
  const web = await startWebServer({ queries: {} as never, agent: {} as never, secret: SECRET, port: 0, bearer: "b".repeat(48), importer });
  closers.push(web.close);
  const base = `http://127.0.0.1:${web.port}`;
  return { base, headers: { cookie: `ts_session=${SECRET}`, origin: base } };
}

async function setup(o: FakeOptions = {}, blocked: () => string | null = () => null) {
  const fake = await startFakeTally({ ledgers: ["Cash", "ABC Traders", "Sales", "CGST", "SGST"].map((name) => ({ name })), ...o });
  const dir = mkdtempSync(join(tmpdir(), "imp-"));
  const importer = createImportApi({ tally: importClient(fake.port, 500), log: openRunLog(join(dir, "run.jsonl")), blocked });
  const { base, headers } = await start(importer);
  closers.push(fake.close);
  const get = (path: string) => fetch(`${base}/api/import/${path}`, { headers });
  const post = (path: string, body?: Buffer | object, h: Record<string, string> = headers) =>
    fetch(`${base}/api/import/${path}`, { method: "POST", headers: h, body: Buffer.isBuffer(body) ? new Uint8Array(body) : JSON.stringify(body ?? {}) });
  const check = async (rows = sale(), ledgers: unknown[][] = []) => {
    const res = await post("check?company=Demo&file=a.xlsx", await book(ledgers, rows));
    go = { ...go, id: ((await res.clone().json()) as any).id };
    return res;
  };
  const finish = async () => {
    for (;;) {
      const r = await (await get("run")).json() as any;
      if (!r.running) return r;
      await new Promise((ok) => setTimeout(ok, 20));
    }
  };
  const imports = () => fake.requests.filter((x) => x.includes("Import Data")).length;
  return { base, headers, fake, get, post, check, finish, imports, importer };
}
let go = { id: "", confirm: "Demo", sendAnyway: [] };

test("needs the sign-in cookie, the own Origin and the right Host; the bearer token is refused", async () => {
  const t = await setup();
  expect((await fetch(`${t.base}/api/import/status`)).status).toBe(401);
  expect((await fetch(`${t.base}/api/import/status`, { headers: { authorization: `Bearer ${"b".repeat(48)}` } })).status).toBe(403);
  expect((await t.post("send", go, { cookie: t.headers.cookie })).status).toBe(403);
  expect((await t.post("send", go, { ...t.headers, origin: "http://evil.example" })).status).toBe(403);
  const status = await new Promise<number>((ok) => request(`${t.base}/api/import/status`, { headers: { ...t.headers, host: "evil.example" } }, (r) => ok(r.statusCode!)).end());
  expect(status).toBe(403);
});
test("paused sync blocks check and send", async () => {
  let why: string | null = null;
  const t = await setup({}, () => why);
  await t.check();
  why = "Sync is paused. Press Resume, then import.";
  expect((await t.post("send", go)).status).toBe(409);
  expect((await t.post("check?company=Demo", Buffer.from("x"))).status).toBe(409);
  expect(t.imports()).toBe(0);
});
test("status, sample and template", async () => {
  const t = await setup();
  expect(await (await t.get("status")).json()).toEqual({ tally: true, companies: ["Demo"], running: false, blocked: "" });
  for (const p of ["sample", "template"]) {
    const r = await t.get(p);
    expect(r.headers.get("content-type")).toContain("spreadsheetml");
    await new ExcelJS.Workbook().xlsx.load((await r.arrayBuffer()) as never);
  }
});
test("status when Tally is off", async () => {
  const t = await setup();
  await t.fake.close();
  expect(await (await t.get("status")).json()).toMatchObject({ tally: false });
});
test("file over 5 MB is refused", async () => {
  const t = await setup();
  expect((await t.post("check?company=Demo&file=a.xlsx", Buffer.alloc(5 * 1024 * 1024 + 1))).status).toBe(413);
});
test("full run: view, send, result file, and no second send", async () => {
  const t = await setup();
  const view = await (await t.check()).json() as any;
  expect(view).toMatchObject({ company: "Demo", file: "a.xlsx", errors: [], canSend: 1, ledgers: 0, debit: 118000, credit: 118000 });
  expect(view.items[0]).toMatchObject({ label: "Sales S-1", party: "ABC Traders", amount: 118000, status: "new", lines: [{ ledger: "ABC Traders", paise: 118000, debit: true }, {}, {}, {}] });
  expect((await t.post("send", { ...go, confirm: "demo" })).status).toBe(400);
  expect((await t.post("send", go)).status).toBe(202);
  expect(await t.finish()).toMatchObject({ total: 1, counts: { created: 1 } });
  expect((await t.post("send", go)).status).toBe(409);
  expect((await t.get("result.xlsx")).status).toBe(200);
  expect(t.imports()).toBe(1);
});
test("errors block sending and can be downloaded", async () => {
  const t = await setup();
  const view = await (await t.check([["V1", "01-12-2026", "Sales", "1", "Nobody", 1, ""], ["V1", "", "", "", "Sales", "", 1]])).json() as any;
  expect(view.errors[0]).toMatchObject({ cell: "Vouchers E2" });
  expect((await t.post("send", go)).status).toBe(400);
  expect((await t.get("problems.xlsx")).status).toBe(200);
  expect(t.imports()).toBe(0);
});
test("two clicks give one run", async () => {
  const t = await setup();
  await t.check();
  const [a, b] = await Promise.all([t.post("send", go), t.post("send", go)]);
  expect([a.status, b.status].sort()).toEqual([202, 409]);
  await t.finish();
  expect(t.imports()).toBe(1);
});
test("Tally changed or company closed after preview: nothing is sent", async () => {
  const t = await setup();
  await t.check();
  t.fake.options.vouchers = [{ date: "20261201", type: "Sales", number: "S-1", party: "ABC Traders", paise: 1 }];
  expect((await t.post("send", go)).status).toBe(409);
  t.fake.options.vouchers = [];
  t.fake.options.companies = ["Another"];
  expect((await t.post("send", go)).status).toBe(409);
  expect(t.imports()).toBe(0);
});
test("unknown entry is blocked until resolved", async () => {
  let hang = true;
  const t = await setup({ onImport: () => (hang ? "hang" : "<RESPONSE><CREATED>1</CREATED></RESPONSE>") });
  await t.check();
  await t.post("send", go);
  const run = await t.finish();
  expect(run.counts).toEqual({ unknown: 1 });
  const key = run.problems[0].key;
  hang = false;
  let view = await (await t.check()).json() as any;
  expect(view).toMatchObject({ canSend: 0, items: [{ status: "skip", unknown: true }] });
  view = await (await t.post("resolve", { key, inTally: false })).json();
  const again = await (await t.check()).json() as any;
  expect(again.canSend).toBe(1);
});

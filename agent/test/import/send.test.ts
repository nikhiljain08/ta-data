import { appendFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { openRunLog } from "../../src/import/runlog";
import { samePlan, send } from "../../src/import/send";
import { TallyNoReply, TallyOff } from "../../src/import/client";
import type { Item, Result, Tally, Voucher } from "../../src/import/types";

const file = () => join(mkdtempSync(join(tmpdir(), "imp-")), "run.jsonl");
const ok = "<RESPONSE><CREATED>1</CREATED><ERRORS>0</ERRORS></RESPONSE>";
const led = (key: string, name: string, status: Item["status"] = "new"): Item => ({ key, kind: "ledger", record: { row: 2, name, group: "G", openingPaise: 0 }, status });
const vou = (key: string, party: string): Item => ({ key, kind: "voucher", status: "new", record: { row: 2, ref: key, date: "20261201", type: "Sales", lines: [
  { row: 2, ledger: party, paise: 1, debit: true }, { row: 3, ledger: "Sales", paise: 1, debit: false }] } as Voucher });
function run(items: Item[], post: Tally["post"], o: { path?: string; stop?: () => boolean } = {}) {
  const log = openRunLog(o.path ?? file());
  const seen: Result[] = [];
  return send({ tally: { post }, log, company: "D", items, shouldStop: o.stop ?? (() => false), onResult: (r) => seen.push(r) }).then((results) => ({ results, seen, log }));
}
const outcomes = (r: Result[]) => Object.fromEntries(r.map((x) => [x.item.key, x.outcome]));

test("ledgers go first, skipped items are not posted, sending is on disk before the request", async () => {
  const path = file();
  const posted: string[] = [];
  const { results, log } = await run([vou("v", "A"), led("l", "A"), led("s", "Old", "skip")], async (xml) => {
    posted.push(xml.includes("All Masters") ? "ledger" : "voucher");
    expect(readFileSync(path, "utf8")).toContain('"sending"');
    return ok;
  }, { path });
  expect(posted).toEqual(["ledger", "voucher"]);
  expect(outcomes(results)).toEqual({ s: "skipped", l: "created", v: "created" });
  expect([...log.done()].sort()).toEqual(["l", "v"]);
});
test("no reply: unknown, the rest is not sent", async () => {
  let n = 0;
  const { results, log } = await run([led("a", "A"), led("b", "B")], async () => { n++; throw new TallyNoReply("x"); });
  expect(n).toBe(1);
  expect(outcomes(results)).toEqual({ a: "unknown", b: "not-sent" });
  expect([...log.unknown()]).toEqual(["a"]);
});
test("Tally off: nothing marked unknown", async () => {
  const { results, log } = await run([led("a", "A"), led("b", "B")], async () => { throw new TallyOff("x"); });
  expect(outcomes(results)).toEqual({ a: "not-sent", b: "not-sent" });
  expect(log.unknown().size).toBe(0);
});
test("a crash after sending leaves unknown, also with a half written line", () => {
  const path = file();
  openRunLog(path).write("k", "sending");
  appendFileSync(path, '{"key":"x","outc');
  const log = openRunLog(path);
  expect([...log.unknown()]).toEqual(["k"]);
  log.resolve("k", false);
  expect(openRunLog(path).unknown().size).toBe(0);
  expect(openRunLog(path).done().size).toBe(0);
  log.resolve("k", true);
  expect([...openRunLog(path).done()]).toEqual(["k"]);
});
test("a failed ledger stops the vouchers that use it", async () => {
  const { results } = await run([led("l", "Bad"), vou("v", "bad "), vou("w", "Other")], async (xml) => (xml.includes("All Masters") ? "<RESPONSE><LINEERROR>no</LINEERROR></RESPONSE>" : ok));
  expect(outcomes(results)).toEqual({ l: "failed", v: "not-sent", w: "created" });
});
test("stop sends no more", async () => {
  let n = 0;
  const { results } = await run([led("a", "A"), led("b", "B")], async () => (n++, ok), { stop: () => n >= 1 });
  expect(outcomes(results)).toEqual({ a: "created", b: "not-sent" });
});
test("samePlan sees a changed status", () => {
  const a = { errors: [], items: [led("a", "A")] };
  expect(samePlan(a, { errors: [], items: [led("a", "A")] })).toBe(true);
  expect(samePlan(a, { errors: [], items: [led("a", "A", "skip")] })).toBe(false);
});

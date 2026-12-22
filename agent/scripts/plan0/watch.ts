// Shows what Tally itself changes when a person edits, deletes or restores something. Not shipped.
// Reads only (the same export requests as the sync, through the real client and guard). Use a DUMMY company or a separate
// COPY, because the person edits and deletes in it. A small one is read whole; a big one gently, a few vouchers in full (BigReader).
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import { parseGroupSummary } from "../../src/tally/balances";
import { TallyClient } from "../../src/tally/client";
import type { EntityName } from "../../src/tally/entities";
import { parseEntity, type EntityRecord } from "../../src/tally/parse";
import { buildCollectionRequest, buildReportRequest } from "../../src/tally/requests";

/** Everything a snapshot holds, by "<kind> <GUID>" (balances: "balance <group> / <ledger>"). */
export type Snapshot = Map<string, Record<string, string>>;

const KINDS: readonly EntityName[] = ["ledger_groups", "ledgers", "stock_items", "vouchers"];
/** More than this is never read whole. */
const MAX_VOUCHERS = 500;
/** In a big company: vouchers read in full at every step, and the widest AlterID range of one request (D68). */
const SAMPLE = 40;
const SLICE = 60;

export type Send = (xml: string) => Promise<string>;

/** Thrown before anything big was asked for. */
export class TooBig extends Error {}

const list = (text: string): Map<string, Record<string, string>> => {
  // A cut-off answer would look like many deletions.
  if (!/<\/ENVELOPE\s*>\s*$/i.test(text)) throw new Error("Tally's answer is cut off");
  const get = (body: string, tag: string): string => new RegExp(`<${tag}\\b[^>]*>\\s*([^<]*?)\\s*<`, "i").exec(body)?.[1] ?? "";
  return new Map([...text.matchAll(/<VOUCHER(?:\s[^>]*)?>([\s\S]*?)<\/VOUCHER\s*>/gi)].map((m) => [get(m[1] as string, "GUID"), { alter_id: get(m[1] as string, "ALTERID"), date: get(m[1] as string, "DATE") }]));
};
const alterIds = (text: string): number[] => {
  if (!/<\/ENVELOPE\s*>\s*$/i.test(text)) throw new Error("Tally's answer is cut off");
  return [...new Set([...text.matchAll(/<ALTERID\b[^>]*>\s*(\d+)/gi)].map((m) => Number(m[1])))].sort((a, b) => a - b);
};

/**
 * The same snapshots for a big company. Light lists of everything (GUID, AlterID, date), and in full only: every ledger and group once and
 * then those with a new AlterID, the vouchers that are new or changed, and a fixed sample of the newest vouchers. The sample is what shows
 * a change that did not move the AlterID.
 */
export class BigReader {
  private masters = new Map<number, [string, Record<string, string>]>();
  private known = new Map<string, Record<string, string>>();
  private sample: string[] = [];
  private groups: string[] = [];

  constructor(private readonly send: Send, private readonly company: string, private readonly from: string, private readonly to: string) {}

  /** Ledgers of the sample: only a rename of one of these can be judged. */
  ledgers(): string[] {
    const out = new Set<string>();
    for (const g of this.sample) for (const m of (this.known.get(g)?.["ledger_entries"] ?? "").matchAll(/"ledger_name":"((?:[^"\\]|\\.)*)"/g)) out.add(JSON.parse(`"${m[1]}"`) as string);
    return [...out];
  }

  private async full(kind: EntityName, ids: number[]): Promise<Map<number, [string, Record<string, string>]>> {
    const out = new Map<number, [string, Record<string, string>]>();
    for (let i = 0; i < ids.length; ) {
      const a = ids[i] as number;
      let end = i;
      while (end < ids.length && (ids[end] as number) - a < SLICE) end++;
      const text = await this.send(buildCollectionRequest(kind, { company: this.company, alter: { from: a, to: ids[end - 1] as number } }));
      for await (const r of parseEntity(kind, (async function* () { yield Buffer.from(text, "utf8"); })())) out.set(Number(r["alter_id"]), [String(r["guid"] ?? ""), flat(r)]);
      i = end;
    }
    return out;
  }

  async snapshot(): Promise<Snapshot> {
    const out: Snapshot = new Map();
    const { company } = this;
    const all = list(await this.send(buildCollectionRequest("vouchers", { company, listOnly: true })));
    const first = this.sample.length === 0;
    if (first) this.sample = [...all].sort((a, b) => Number(b[1]["alter_id"]) - Number(a[1]["alter_id"])).slice(0, SAMPLE).map(([g]) => g);
    const want = [...all].filter(([g, r]) => this.sample.includes(g) || (!first && this.known.get(g)?.["alter_id"] !== r["alter_id"])).map(([, r]) => Number(r["alter_id"])).sort((a, b) => a - b);
    const got = new Map([...(await this.full("vouchers", want)).values()]);
    for (const [g, r] of all) {
      const old = this.known.get(g);
      // Not read in full this time and not changed: as it was, so it does not look like a change.
      const now = got.get(g) ?? (old !== undefined && old["alter_id"] === r["alter_id"] ? old : r);
      this.known.set(g, now);
      out.set(`vouchers ${g}`, now);
    }
    for (const g of [...this.known.keys()]) if (!all.has(g)) this.known.delete(g);
    for (const kind of ["ledger_groups", "ledgers"] as const) {
      const ids = alterIds(await this.send(buildCollectionRequest(kind, { company, idsOnly: true })));
      const offset = kind === "ledgers" ? 0.5 : 0; // groups and ledgers share one map
      for (const [id, r] of await this.full(kind, ids.filter((i) => !this.masters.has(i + offset)))) this.masters.set(id + offset, r);
      for (const i of ids) {
        const m = this.masters.get(i + offset);
        out.set(`${kind} ${m?.[0] ?? `(not read, AlterID ${i})`}`, m?.[1] ?? { alter_id: String(i) });
      }
    }
    // The groups of the sample's ledgers, chosen once, so the same balances are compared every time.
    const names = new Set(this.ledgers());
    if (first) this.groups = [...new Set([...out].filter(([k, r]) => k.startsWith("ledgers ") && names.has(r["name"] ?? "")).map(([, r]) => r["parent"] ?? "").filter((p) => p !== ""))];
    for (const g of this.groups) {
      for (const [name, v] of parseGroupSummary(await this.send(buildReportRequest("Group Summary", company, this.from, this.to, false, g)))) out.set(`balance ${g} / ${name}`, { closing: String(v) });
    }
    return out;
  }
}

export async function snapshot(send: (xml: string) => Promise<string>, company: string, from: string, to: string): Promise<Snapshot> {
  const out: Snapshot = new Map();
  // Counted before anything big is asked for.
  const ids = await send(buildCollectionRequest("vouchers", { company, idsOnly: true }));
  const n = [...ids.matchAll(/<ALTERID\b/gi)].length;
  if (n > MAX_VOUCHERS) throw new TooBig(`This company has ${n} vouchers.`);
  const groups = new Set<string>();
  for (const kind of KINDS) {
    const text = await send(buildCollectionRequest(kind, { company }));
    const skipped: string[] = [];
    for await (const r of parseEntity(kind, (async function* () { yield Buffer.from(text, "utf8"); })(), { onSkip: (s) => skipped.push(s.reason) })) {
      out.set(`${kind} ${String(r["guid"] ?? "(no GUID)")}`, flat(r));
      if (kind === "ledgers" && typeof r["parent"] === "string" && r["parent"] !== "") groups.add(r["parent"]);
    }
    if (skipped.length > 0) out.set(`${kind} could not be read`, { reasons: skipped.join("; ") });
  }
  for (const g of groups) {
    for (const [name, v] of parseGroupSummary(await send(buildReportRequest("Group Summary", company, from, to, false, g)))) out.set(`balance ${g} / ${name}`, { closing: String(v) });
  }
  return out;
}

const flat = (r: EntityRecord): Record<string, string> => Object.fromEntries(Object.entries(r).map(([k, v]) => [k, typeof v === "string" ? v : JSON.stringify(v)]));
const top = (s: Snapshot, kind: string): number => Math.max(0, ...[...s].filter(([k]) => k.startsWith(`${kind} `)).map(([, r]) => Number(r["alter_id"] ?? 0)));
const label = (r: Record<string, string>): string => ["voucher_type", "voucher_number", "date", "name", "alter_id", "closing"].filter((k) => r[k] !== undefined).map((k) => `${k}=${r[k]}`).join(" ");

export function compare(a: Snapshot, b: Snapshot): string[] {
  const out: string[] = [];
  for (const [k, r] of a) if (!b.has(k)) out.push(`GONE     ${k}  ${label(r)}`);
  for (const [k, r] of b) {
    const old = a.get(k);
    if (old === undefined) out.push(`NEW      ${k}  ${label(r)}`);
    else {
      const diff = [...new Set([...Object.keys(old), ...Object.keys(r)])].filter((f) => old[f] !== r[f]);
      if (diff.length > 0) {
        out.push(`CHANGED  ${k}  ${label(r)}`);
        for (const f of diff) out.push(`           ${f}: ${old[f] ?? "-"}  ->  ${r[f] ?? "-"}`);
        // The dangerous case: a sync that asks only for higher AlterIDs never sees this.
        if (r["alter_id"] !== undefined && !diff.includes("alter_id")) out.push("           !! changed, but its AlterID did NOT change");
      }
    }
  }
  for (const kind of KINDS) {
    const [x, y] = [top(a, kind), top(b, kind)];
    out.push(`highest AlterID of ${kind}: ${x} -> ${y}${y < x ? "  !! went DOWN" : ""}`);
  }
  return out;
}

/** A period change makes thousands of vouchers "gone": the first few and the number say enough. */
export function shorten(lines: string[], keep = 25): string[] {
  const out: string[] = [];
  for (const word of ["GONE", "NEW", "CHANGED"]) {
    const n = lines.filter((l) => l.startsWith(word)).length;
    if (n > keep) out.push(`${word}: ${n} in all, the first ${keep} are shown`);
  }
  const seen = new Map<string, number>();
  let show = true;
  for (const l of lines) {
    const word = /^(GONE|NEW|CHANGED)/.exec(l)?.[1];
    if (word !== undefined) {
      seen.set(word, (seen.get(word) ?? 0) + 1);
      show = (seen.get(word) as number) <= keep;
    } else if (l.startsWith("highest")) show = true;
    if (show) out.push(l);
  }
  return out;
}

export const STEPS = [
  "Change only the narration of one voucher and save it",
  "Change the amount of one voucher",
  "Open one voucher and save it without a change",
  "Change the date of one voucher",
  "Change the voucher number of one voucher",
  "Cancel one voucher (Alt+X)",
  "Delete the NEWEST voucher (Alt+D)",
  "Create one new voucher (is the deleted one's GUID or AlterID used again?)",
  "Delete an OLD voucher (Alt+D)",
  "Rename a ledger that has vouchers",
  "Change the opening balance of one ledger",
  "Create a ledger without vouchers, press Enter here, then delete it as an extra step",
  "Change the period (Alt+F2) to one month that leaves out some vouchers",
  "Set the period back to the full year",
  "Make a backup in Tally, create one voucher, press Enter here, then restore the backup as an extra step",
  "Create one new voucher after the restore (are the old GUID and AlterID used again?)",
];

async function main(): Promise<void> {
  const [company, from = "20260401", to = "20270331", port = "9000"] = process.argv.slice(2).filter((a) => a !== "--");
  if (company === undefined) throw new Error('Usage: npm run tally:watch -- "Dummy Company" 20260401 20270331');
  const client = new TallyClient({ host: "127.0.0.1", port: Number(port), timeoutMs: 60_000 });
  let rest = 300;
  let slowest = 0;
  const send = async (xml: string): Promise<string> => {
    await new Promise((r) => setTimeout(r, rest));
    const t0 = Date.now();
    const text = await client.send(xml);
    const ms = Date.now() - t0;
    slowest = Math.max(slowest, ms);
    // Tally rests at least twice as long as it worked.
    rest = Math.min(30_000, Math.max(rest > 300 ? 1500 : 300, ms * 2));
    return text;
  };
  const dir = join("plan0-out", `watch-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  mkdirSync(dir, { recursive: true });
  const say = (s: string): void => {
    console.log(s);
    appendFileSync(join(dir, "report.txt"), `${s}\n`);
  };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  say(`Company: ${company}. This tool only reads. Do every step yourself in Tally, only in a DUMMY company or a separate COPY.`);
  let read = (): Promise<Snapshot> => snapshot(send, company, from, to);
  let big: BigReader | null = null;
  let last: Snapshot;
  try {
    last = await read();
  } catch (e) {
    if (!(e instanceof TooBig)) throw e;
    say(`${e.message} It will be read gently, so each step takes longer.`);
    const a = (await rl.question("\nThe steps EDIT and DELETE vouchers. Is this a separate copy, in its own data folder, and not the books in daily use?\nType COPY to go on: ")).trim();
    if (a !== "COPY") {
      rl.close();
      console.log("Stopped. Nothing was changed.");
      return;
    }
    rest = 1500;
    big = new BigReader(send, company, from, to);
    read = () => (big as BigReader).snapshot();
    last = await read();
  }
  say(`Read ${[...last.keys()].filter((k) => k.startsWith("vouchers ")).length} vouchers. Slowest answer from Tally: ${slowest} ms.`);
  if (big !== null) say(`For the rename step, rename one of these ledgers: ${big.ledgers().slice(0, 15).join(", ")}`);
  const save = (n: number): void => writeFileSync(join(dir, `${String(n).padStart(2, "0")}.json`), JSON.stringify([...last], null, 1));
  save(0);
  for (let i = 0, n = 1; ; n++) {
    const step = STEPS[i];
    const a = (await rl.question(`\n${step === undefined ? "All steps done. Any extra step" : `Step ${i + 1} of ${STEPS.length}: ${step}`}.\nEnter = done, text = you did something else (say what), s = skip, q = quit: `)).trim();
    if (a === "q" || (a === "" && step === undefined)) break;
    if (a === "s") {
      i++;
      continue;
    }
    try {
      slowest = 0;
      const next = await read();
      say(`\n--- ${a === "" ? step : `extra: ${a}`}`);
      for (const l of shorten(compare(last, next))) say(l);
      say(`slowest answer from Tally: ${slowest} ms`);
      last = next;
      save(n);
      if (a === "") i++;
    } catch (e) {
      say(`Could not read Tally: ${e instanceof Error ? e.message : "unknown"}. Check Tally, then answer again.`);
    }
  }
  rl.close();
  console.log(`\nSaved: ${join(dir, "report.txt")}`);
}

// The tests import this file; only a person starting it runs the steps.
if (process.env["VITEST"] === undefined) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}

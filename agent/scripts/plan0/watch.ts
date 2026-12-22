// Shows what Tally itself changes when a person edits, deletes or restores something. Not shipped.
// Reads only (the same export requests as the sync, through the real client and guard). Use a small DUMMY company:
// it reads whole lists at once.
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
/** More than this is not a dummy company. */
const MAX_VOUCHERS = 500;

export async function snapshot(send: (xml: string) => Promise<string>, company: string, from: string, to: string): Promise<Snapshot> {
  const out: Snapshot = new Map();
  // Counted before anything big is asked for.
  const ids = await send(buildCollectionRequest("vouchers", { company, idsOnly: true }));
  const n = [...ids.matchAll(/<ALTERID\b/gi)].length;
  if (n > MAX_VOUCHERS) throw new Error(`This company has ${n} vouchers. Use a small dummy company (at most ${MAX_VOUCHERS}).`);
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
  const client = new TallyClient({ host: "127.0.0.1", port: Number(port), timeoutMs: 20_000 });
  const send = async (xml: string): Promise<string> => {
    await new Promise((r) => setTimeout(r, 300));
    return client.send(xml);
  };
  const dir = join("plan0-out", `watch-${new Date().toISOString().replace(/[:.]/g, "-")}`);
  mkdirSync(dir, { recursive: true });
  const say = (s: string): void => {
    console.log(s);
    appendFileSync(join(dir, "report.txt"), `${s}\n`);
  };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  say(`Company: ${company}. This tool only reads. Do every step yourself in Tally, in a DUMMY company.`);
  let last = await snapshot(send, company, from, to);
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
      const next = await snapshot(send, company, from, to);
      say(`\n--- ${a === "" ? step : `extra: ${a}`}`);
      for (const l of compare(last, next)) say(l);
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

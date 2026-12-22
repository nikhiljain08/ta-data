// Records everything that changes in one Tally company, field by field, for as long as it runs. Not shipped.
// Reads only: the sync's own export requests, through the real client and guard, one at a time and with rests (D64, D65, D68).
// Its findings are evidence for the sync rules: what moves an AlterID, what a deletion or a restore looks like, what we do not read.
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline/promises";
import Database from "better-sqlite3-multiple-ciphers";
import { SaxesParser } from "saxes";
import { parseGroupSummary } from "../../src/tally/balances";
import { TallyClient } from "../../src/tally/client";
import { ENTITY_ORDER, ENTITY_SPECS, type EntityName, type EntitySpec } from "../../src/tally/entities";
import { TallyAppError, TallyTimeout } from "../../src/tally/errors";
import { COMPANY_NAME_PATTERN } from "../../src/tally/guard";
import { buildCollectionRequest, buildObjectRequest, buildReportRequest } from "../../src/tally/requests";

export type Send = (xml: string) => Promise<string>;
export type Fields = Record<string, string>;
/** The person stopped the tool: nothing was sent, so nothing failed. */
export class Stopped extends Error {}

// ---------- reading Tally's XML without knowing the fields ----------

interface El { name: string; attrs: Record<string, string>; kids: El[]; text: string }

const allowed = (c: number): boolean => c === 9 || c === 10 || c === 13 || (c >= 0x20 && c < 0xd800) || (c > 0xdfff && c < 0xfffe) || (c > 0xffff && c <= 0x10ffff);
/** Tally writes characters XML forbids, such as &#4; */
const clean = (s: string): string =>
  s.replace(/&#(?:[xX]([0-9a-fA-F]+)|(\d+));/g, (all, h?: string, d?: string) => (allowed(h !== undefined ? parseInt(h, 16) : Number(d)) ? all : "")).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "");

/** Every element with this tag as flat fields: "A/B[2]" for the second B in A, "A@X" for an attribute. A cut-off or broken answer throws. */
export function readAll(text: string, tag: string): Fields[] {
  const out: Fields[] = [];
  const stack: El[] = [];
  let top: El | null = null;
  let closed = false;
  const p = new SaxesParser({ xmlns: false });
  p.on("error", (e) => { throw new Error(`Tally's answer is not readable: ${e.message}`); });
  p.on("opentag", (t) => {
    const el: El = { name: t.name.toUpperCase(), attrs: t.attributes as Record<string, string>, kids: [], text: "" };
    if (top !== null) stack.at(-1)?.kids.push(el);
    else if (el.name === tag) top = el;
    stack.push(el);
  });
  p.on("text", (t) => { const e = stack.at(-1); if (e) e.text += t; });
  p.on("cdata", (t) => { const e = stack.at(-1); if (e) e.text += t; });
  p.on("closetag", () => {
    const e = stack.pop() as El;
    if (e === top) { out.push(flat(e)); top = null; }
    if (stack.length === 0) closed = true;
  });
  p.write(clean(text)).close();
  if (!closed) throw new Error("Tally's answer is cut off");
  return out;
}

function flat(el: El): Fields {
  const out: Fields = {};
  const walk = (e: El, path: string): void => {
    for (const [a, v] of Object.entries(e.attrs)) if (a.toUpperCase() !== "TYPE" && v.trim() !== "") out[`${path}@${a.toUpperCase()}`] = v.trim();
    const total = new Map<string, number>();
    for (const k of e.kids) total.set(k.name, (total.get(k.name) ?? 0) + 1);
    const at = new Map<string, number>();
    for (const k of e.kids) {
      const n = (at.get(k.name) ?? 0) + 1;
      at.set(k.name, n);
      // A list always carries its position, so one line becoming two is one new line and not a renamed field.
      walk(k, `${path === "" ? "" : `${path}/`}${k.name}${k.name.endsWith(".LIST") || (total.get(k.name) as number) > 1 ? `[${n}]` : ""}`);
    }
    if (e.kids.length === 0 && path !== "") out[path] = e.text.trim();
  };
  walk(el, "");
  return out;
}

export const plain = (path: string): string => path.replace(/\[\d+\]/g, "");
export const diff = (a: Fields, b: Fields): Record<string, [string | null, string | null]> =>
  Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => (a[k] ?? "") !== (b[k] ?? "")).map((k) => [k, [a[k] ?? null, b[k] ?? null]]));

/** The fields the app reads, in the same spelling. */
export function appReads(spec: EntitySpec): Set<string> {
  const one = (p: string): string[] => (p.includes("/") ? [p] : [p, `@${p}`]);
  return new Set([
    ...spec.fields.filter((f) => f.unsafe !== true).flatMap((f) => f.paths.flatMap(one)),
    ...spec.children.flatMap((c) => c.paths.flatMap((base) => c.fields.flatMap((f) => f.paths.map((p) => `${base}/${p}`)))),
  ]);
}

/** Sum of a voucher's ledger lines, or null when there are none or an amount is not a plain number (foreign currency). */
export function lineSum(f: Fields): bigint | null {
  for (const list of ["ALLLEDGERENTRIES.LIST", "LEDGERENTRIES.LIST"]) {
    const amounts = Object.entries(f).filter(([k]) => plain(k) === `${list}/AMOUNT`).map(([, v]) => v);
    if (amounts.length === 0) continue;
    if (amounts.some((v) => !/^-?\d*(?:\.\d{1,6})?$/.test(v))) return null;
    return amounts.reduce((s, v) => {
      const [i = "", d = ""] = v.replace("-", "").split(".");
      const n = BigInt(`${i || "0"}${d.padEnd(6, "0")}`);
      return s + (v.startsWith("-") ? -n : n);
    }, 0n);
  }
  return null;
}

// ---------- the monitor ----------

const VOUCHERS: EntityName = "vouchers";
const LINE_LEDGER = /^(?:ALL)?LEDGERENTRIES\.LIST(?:\[\d+\])?\/LEDGERNAME$/;
const SAMPLE_ALL: Partial<Record<EntityName, number>> = { vouchers: 20, ledgers: 10, stock_items: 10, ledger_groups: 3, voucher_types: 5, units: 2, godowns: 2, stock_groups: 2 };

interface Row { kind: string; key: string; alter_id: number; date: string; fields: string | null; read_at: string; gone: number }
export interface Event { id: number; round: number; at: string; type: string; kind: string; key: string; detail: Record<string, unknown> }

export interface MonitorOptions {
  send: Send;
  db: string;
  company: string;
  from: string;
  to: string;
  /** Ask for every field Tally has, one record at a time. Never tried on real books. */
  allFields?: boolean;
  /** Requests one round may use for new and changed records, and for reading old ones again. */
  changeReads?: number;
  oldReads?: number;
  say?: (line: string) => void;
  now?: () => Date;
}

export class Monitor {
  readonly db: Database.Database;
  private round = 0;
  /** Records of one request: starts small and grows only while Tally answers fast (D68). */
  private size = 10;
  private printed = 0;
  private told = new Map<string, number>();

  constructor(private readonly o: MonitorOptions) {
    this.db = new Database(o.db);
    this.db.pragma("journal_mode = WAL");
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS rec (kind TEXT, key TEXT, alter_id INTEGER, date TEXT, fields TEXT, read_at TEXT NOT NULL DEFAULT '', gone INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (kind, key));
      CREATE INDEX IF NOT EXISTS rec_alter ON rec (kind, gone, alter_id);
      CREATE TABLE IF NOT EXISTS event (id INTEGER PRIMARY KEY, round INTEGER, at TEXT, type TEXT, kind TEXT, key TEXT, detail TEXT);
      CREATE TABLE IF NOT EXISTS field (kind TEXT, path TEXT, filled INTEGER, PRIMARY KEY (kind, path));
      CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);`);
    this.round = Number(this.meta("round") ?? 0);
    // Still set: the last run ended while Tally was working on this request, most likely because Tally crashed on it.
    const asking = this.meta("asking");
    if (asking !== null && asking !== "") this.block(asking, "Tally did not come back from it");
  }

  private now(): string { return (this.o.now?.() ?? new Date()).toISOString(); }
  meta(k: string): string | null { return (this.db.prepare("SELECT v FROM meta WHERE k = ?").pluck().get(k) as string | undefined) ?? null; }
  private setMeta(k: string, v: string): void { this.db.prepare("INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v").run(k, v); }
  private rows(kind: string, where = "gone = 0"): Row[] { return this.db.prepare(`SELECT * FROM rec WHERE kind = ? AND ${where}`).all(kind) as Row[]; }
  private row(kind: string, key: string): Row | undefined { return this.db.prepare("SELECT * FROM rec WHERE kind = ? AND key = ?").get(kind, key) as Row | undefined; }
  events(after = 0): Event[] {
    return (this.db.prepare("SELECT * FROM event WHERE id > ? ORDER BY id").all(after) as (Omit<Event, "detail"> & { detail: string })[]).map((e) => ({ ...e, detail: JSON.parse(e.detail) as Record<string, unknown> }));
  }

  private put(kind: string, key: string, alter: number, date: string, f: Fields | null): void {
    this.db.prepare(`INSERT INTO rec (kind, key, alter_id, date, fields, read_at, gone) VALUES (?, ?, ?, ?, ?, ?, 0)
      ON CONFLICT (kind, key) DO UPDATE SET alter_id = excluded.alter_id, date = excluded.date, fields = excluded.fields, read_at = excluded.read_at, gone = 0`)
      .run(kind, key, alter, date, f === null ? null : JSON.stringify(f), f === null ? "" : this.now());
  }

  private event(type: string, kind: string, key: string, detail: Record<string, unknown>): void {
    this.db.prepare("INSERT INTO event (round, at, type, kind, key, detail) VALUES (?, ?, ?, ?, ?, ?)").run(this.round, this.now(), type, kind, key, JSON.stringify(detail));
    if (type === "problem") {
      // One mistake repeated a thousand times must not hide the rest; the report has the count.
      const n = (this.told.get(String(detail["what"])) ?? 0) + 1;
      this.told.set(String(detail["what"]), n);
      if (n > 3) return;
    } else this.printed++;
    if (this.printed <= 25 || type === "problem") this.o.say?.(describe({ id: 0, round: this.round, at: this.now(), type, kind, key, detail }));
    else if (this.printed === 26) this.o.say?.("  ... more in this round; all of them are saved");
  }
  /** The same fact about the same version of a record is told once. */
  private once(what: string, kind: string, key: string, alter: number): void {
    const k = `once:${what}:${kind}:${key}:${alter}`;
    if (this.meta(k) !== null) return;
    this.setMeta(k, "1");
    this.event("problem", kind, key, { what, alter });
  }
  note(text: string): void { this.event("note", "", "", { text }); }

  private req(kind: EntityName, more: { idsOnly?: boolean; listOnly?: boolean; alter?: { from: number; to: number } }): string {
    return buildCollectionRequest(kind, { company: this.o.company, ...more });
  }

  /** What was just read, against what was known. `base`: the first time, so new is not news. */
  private take(kind: EntityName, f: Fields, base: boolean): string {
    const alter = Number(f["ALTERID"] ?? 0);
    const key = f["GUID"] || `no GUID, AlterID ${alter}`;
    const old = this.row(kind, key);
    const seen = this.db.prepare("INSERT INTO field (kind, path, filled) VALUES (?, ?, ?) ON CONFLICT (kind, path) DO UPDATE SET filled = max(filled, excluded.filled)");
    for (const [p, v] of Object.entries(f)) seen.run(kind, plain(p), v === "" ? 0 : 1);
    const before = old?.fields == null ? null : (JSON.parse(old.fields) as Fields);
    const top = Number(this.meta(`top:${kind}`) ?? 0);
    this.put(kind, key, alter, f["DATE"] ?? "", f);
    const about = { ...title(kind, f), alter, ledgers: ledgersOf(f) };
    if (old === undefined) {
      if (!base) {
        this.event("new", kind, key, { ...about, fields: f });
        if (alter <= top) this.once("a new record got an AlterID that is not higher than all before it", kind, key, alter);
      }
    } else if (before === null) {
      if (old.alter_id !== alter) this.event("changed", kind, key, { ...about, alterBefore: old.alter_id, unknownBefore: true });
    } else {
      const d = diff(before, f);
      delete d["ALTERID"];
      const names = [...new Set([...ledgersOf(before), ...ledgersOf(f)])];
      if (Object.keys(d).length > 0 || old.alter_id !== alter) this.event("changed", kind, key, { ...about, ledgers: names, alterBefore: old.alter_id, diff: d });
      if (Object.keys(d).length > 0 && old.alter_id === alter) this.event("problem", kind, key, { what: "changed, but its AlterID did not change", alter, fields: [...new Set(Object.keys(d).map(plain))] });
      if (alter < old.alter_id) this.once("its AlterID went down", kind, key, alter);
    }
    if (kind === VOUCHERS && f["ISCANCELLED"] !== "Yes" && (lineSum(f) ?? 0n) !== 0n) this.once("its ledger lines do not add up to 0", kind, key, alter);
    return key;
  }

  /** Records with these AlterIDs, in small ranges. Returns the AlterIDs that came, or null for the part the budget did not reach. */
  private async read(kind: EntityName, ids: number[], budget: { left: number }, base: boolean): Promise<{ got: Set<number>; keys: Set<string>; done: boolean }> {
    const got = new Set<number>();
    const keys = new Set<string>();
    const sorted = [...ids].sort((a, b) => b - a); // newest first
    let i = 0;
    while (i < sorted.length && budget.left > 0) {
      const hi = sorted[i] as number;
      let end = i;
      while (end < sorted.length && hi - (sorted[end] as number) < this.size) end++;
      const lo = sorted[end - 1] as number;
      budget.left--;
      const t0 = Date.now();
      const text = await this.o.send(this.req(kind, { alter: { from: lo, to: hi } }));
      const ms = Date.now() - t0;
      const found = readAll(text, ENTITY_SPECS[kind].tag);
      this.db.transaction(() => {
        for (const f of found) {
          got.add(Number(f["ALTERID"] ?? 0));
          keys.add(this.take(kind, f, base));
        }
      })();
      this.size = ms > 5000 ? Math.max(5, this.size >> 1) : ms < 2500 ? Math.min(60, this.size + 10) : this.size;
      i = end;
    }
    return { got, keys, done: i >= sorted.length };
  }

  private async kind(kind: EntityName, budget: { left: number }): Promise<Set<string>> {
    const isV = kind === VOUCHERS;
    const listed = readAll(await this.o.send(this.req(kind, isV ? { listOnly: true } : { idsOnly: true })), ENTITY_SPECS[kind].tag).map((f) => ({ key: f["GUID"] ?? "", alter: Number(f["ALTERID"] ?? 0), date: f["DATE"] ?? "" }));
    const base = this.meta(`base:${kind}`) === null;
    const alive = this.rows(kind);
    // An empty list is a closed company or another period far more often than a company with everything deleted.
    if (listed.length === 0 && alive.length > 0) {
      this.o.say?.(`  Tally lists no ${kind} now (closed company or another period?). Not counted as deleted.`);
      return new Set();
    }
    const known = new Map(alive.map((r) => [r.key, r]));
    const gone = new Map(this.rows(kind, "gone = 1").map((r) => [r.key, r]));
    let changed = new Set<string>();
    let judge = true;
    if (isV) {
      const back = listed.filter((l) => gone.has(l.key));
      this.db.transaction(() => {
        if (base) for (const l of listed) if (l.key !== "" && !known.has(l.key)) this.put(kind, l.key, l.alter, l.date, null);
        for (const l of back) this.db.prepare("UPDATE rec SET gone = 0 WHERE kind = ? AND key = ?").run(kind, l.key);
        this.many("back", kind, back.map((l) => gone.get(l.key) as Row), alive.length);
      })();
      const want = base ? [] : listed.filter((l) => { const r = known.get(l.key) ?? gone.get(l.key); return r === undefined || r.alter_id !== l.alter || r.date !== l.date; });
      const res = await this.read(kind, want.map((l) => l.alter), budget, base);
      changed = res.keys;
      if (res.done) for (const l of want) if (!res.got.has(l.alter)) this.once("listed by Tally but not returned when asked (perhaps changed in between)", kind, l.key, l.alter);
    } else {
      const have = new Set(alive.map((r) => r.alter_id));
      const want = listed.map((l) => l.alter).filter((a) => !have.has(a));
      // The first time everything is read: a master is known by its GUID, and the light list has only AlterIDs.
      const res = await this.read(kind, want, base ? { left: Infinity } : budget, base);
      changed = res.keys;
      judge = res.done && want.every((a) => res.got.has(a));
    }
    if (judge) {
      const keys = new Set(listed.map((l) => l.key));
      const ids = new Set(listed.map((l) => l.alter));
      const lost = this.rows(kind).filter((r) => (isV ? known.has(r.key) && !keys.has(r.key) : !ids.has(r.alter_id)));
      this.db.transaction(() => {
        for (const r of lost) this.db.prepare("UPDATE rec SET gone = 1 WHERE kind = ? AND key = ?").run(kind, r.key);
        this.many("gone", kind, lost, alive.length);
        this.setMeta(`top:${kind}`, String(listed.reduce((m, l) => Math.max(m, l.alter), Number(this.meta(`top:${kind}`) ?? 0))));
        this.setMeta(`base:${kind}`, "1");
      })();
    }
    return base ? new Set() : changed;
  }

  /** Many at once is a change of period or a restore, not many deletions: told as one. */
  private many(type: "gone" | "back", kind: string, rows: Row[], of: number): void {
    if (rows.length > 20 && rows.length > of * 0.2) {
      const dates = rows.map((r) => r.date).filter((d) => d !== "").sort();
      const left = this.rows(kind).map((r) => r.date).filter((d) => d !== "").sort();
      this.event(`many ${type}`, kind, "", { count: rows.length, of, dates: [dates[0], dates.at(-1)], datesLeft: [left[0], left.at(-1)] });
      return;
    }
    for (const r of rows) {
      const f = r.fields === null ? {} : (JSON.parse(r.fields) as Fields);
      this.event(type, kind, r.key, { ...title(kind, f), alter: r.alter_id, date: r.date, ledgers: ledgersOf(f), ...(r.fields === null ? { unknownBefore: true } : type === "gone" ? { fields: f } : {}) });
    }
  }

  /** Old records again, longest ago first: the only way to see a change that did not move the AlterID. */
  private async old(budget: { left: number }): Promise<void> {
    while (budget.left > 0) {
      const r = this.db.prepare(`SELECT * FROM rec WHERE gone = 0 AND alter_id > 0 AND kind IN (${ENTITY_ORDER.map(() => "?").join(",")}) ORDER BY read_at, alter_id DESC LIMIT 1`).get(...ENTITY_ORDER) as Row | undefined;
      if (r === undefined) return;
      const range = this.db.prepare("SELECT key, alter_id FROM rec WHERE kind = ? AND gone = 0 AND alter_id <= ? AND alter_id > ?").all(r.kind, r.alter_id, r.alter_id - this.size) as { key: string; alter_id: number }[];
      await this.read(r.kind as EntityName, range.map((x) => x.alter_id), budget, false);
      // Also the ones that did not come, or the same range would be asked for ever.
      for (const x of range) this.db.prepare("UPDATE rec SET read_at = ? WHERE kind = ? AND key = ?").run(this.now(), r.kind, x.key);
    }
  }

  private ledgerGroups(): Map<string, string> {
    return new Map(this.rows("ledgers").map((r) => { const f = JSON.parse(r.fields ?? "{}") as Fields; return [f["NAME"] || f["@NAME"] || "", f["PARENT"] ?? ""] as [string, string]; }).filter(([n, g]) => n !== "" && COMPANY_NAME_PATTERN.test(g)));
  }

  private async balances(names: Set<string>): Promise<void> {
    const parent = this.ledgerGroups();
    const groups = [...new Set(parent.values())];
    const last = (g: string): number => Number(this.meta(`bal:${this.o.from}-${this.o.to}:${g}`) ?? -1);
    // The groups that should have moved, and one more in turn.
    const turn = groups.sort((a, b) => last(a) - last(b));
    const pick = new Set([...turn.filter((g) => last(g) < 0), ...[...names].map((n) => parent.get(n) ?? "").filter((g) => g !== ""), ...turn.slice(0, 1)]);
    for (const g of pick) {
      const seenUpTo = Number(this.db.prepare("SELECT coalesce(max(id), 0) FROM event").pluck().get());
      const now = parseGroupSummary(await this.o.send(buildReportRequest("Group Summary", this.o.company, this.o.from, this.o.to, false, g)));
      const kind = `balance ${this.o.from}-${this.o.to}`;
      const first = last(g) < 0;
      this.db.transaction(() => {
        const before = new Map(this.rows(kind).filter((r) => r.date === g).map((r) => [r.key.slice(g.length + 3), (JSON.parse(r.fields as string) as Fields)["CLOSING"] as string]));
        // Tally leaves a zero balance out, so a missing name is 0.
        for (const n of new Set([...before.keys(), ...now.keys()])) {
          const [a, b] = [before.get(n) ?? "0", String(now.get(n) ?? 0)];
          if (a === b && before.has(n)) continue;
          this.put(kind, `${g} / ${n}`, 0, g, { CLOSING: b });
          if (!first && a !== b) this.event("balance", "balance", n, { group: g, before: a, after: b, since: last(g), ledger: parent.has(n) });
        }
        this.setMeta(`bal:${this.o.from}-${this.o.to}:${g}`, String(seenUpTo));
      })();
    }
  }

  private block(kind: string, why: string): void {
    this.setMeta(`blocked:${kind}`, "1");
    this.setMeta("asking", "");
    this.event("problem", kind, "", { what: `asking for every field of ${kind} failed (${why}); it is never asked again` });
  }

  /** Every field of one record. One at a time, noted before it is sent, and never again for a kind that failed once. */
  private async everyField(kind: EntityName, key: string): Promise<void> {
    if (this.meta(`blocked:${kind}`) !== null) return;
    const r = this.row(kind, key);
    if (r === undefined || r.gone === 1 || r.fields === null) return;
    const f = JSON.parse(r.fields) as Fields;
    const spec = ENTITY_SPECS[kind];
    let xml: string;
    if (kind === VOUCHERS) {
      xml = this.req(kind, { alter: { from: r.alter_id, to: r.alter_id } }).replace(/<FETCH>[^<]*<\/FETCH><NATIVEMETHOD>[^<]*<\/NATIVEMETHOD>/, "<FETCH>*, AllLedgerEntries.*, AllInventoryEntries.*</FETCH><NATIVEMETHOD>*</NATIVEMETHOD>");
    } else {
      const name = f["NAME"] || f["@NAME"] || "";
      if (!COMPANY_NAME_PATTERN.test(name)) return;
      xml = buildObjectRequest(spec.type, name, this.o.company);
    }
    this.setMeta("asking", kind);
    let found: Fields[];
    try {
      found = readAll(await this.o.send(xml), spec.tag);
    } catch (e) {
      if (e instanceof Stopped) {
        this.setMeta("asking", "");
        throw e;
      }
      this.block(kind, e instanceof Error ? e.name : "error");
      if (e instanceof TallyAppError) return;
      throw e;
    }
    this.setMeta("asking", "");
    const now = found[0];
    if (now === undefined) return this.block(kind, "Tally returned nothing");
    this.db.transaction(() => {
      const old = this.row(`all ${kind}`, key);
      const seen = this.db.prepare("INSERT INTO field (kind, path, filled) VALUES (?, ?, ?) ON CONFLICT (kind, path) DO UPDATE SET filled = max(filled, excluded.filled)");
      for (const [p, v] of Object.entries(now)) seen.run(kind, plain(p), v === "" ? 0 : 1);
      this.put(`all ${kind}`, key, 0, "", now);
      if (old === undefined) return;
      const d = diff(JSON.parse(old.fields as string) as Fields, now);
      delete d["ALTERID"];
      if (Object.keys(d).length > 0) this.event("every field", kind, key, { ...title(kind, f), alter: r.alter_id, diff: d });
    })();
  }

  /** One look at everything. */
  async look(): Promise<void> {
    this.round++;
    this.printed = 0;
    this.told.clear();
    this.setMeta("round", String(this.round));
    const start = Number(this.db.prepare("SELECT coalesce(max(id), 0) FROM event").pluck().get());
    const budget = { left: this.o.changeReads ?? 20 };
    const wide: [EntityName, string][] = [];
    for (const k of ENTITY_ORDER) for (const key of await this.kind(k, budget)) wide.push([k, key]);
    await this.old({ left: this.o.oldReads ?? 3 });
    const names = new Set(this.events(start).flatMap((e) => (Array.isArray(e.detail["ledgers"]) ? (e.detail["ledgers"] as string[]) : [])));
    await this.balances(names);
    if (this.o.allFields === true) {
      for (const [k, n] of Object.entries(SAMPLE_ALL) as [EntityName, number][]) {
        if (this.meta(`sample:${k}`) !== null) continue;
        for (const r of this.db.prepare("SELECT key FROM rec WHERE kind = ? AND gone = 0 AND fields IS NOT NULL ORDER BY alter_id DESC LIMIT ?").all(k, n) as { key: string }[]) wide.push([k, r.key]);
        this.setMeta(`sample:${k}`, "1");
      }
      for (const [k, key] of wide.filter(([k]) => k !== "purchase_orders").slice(0, 80)) await this.everyField(k, key);
    }
  }

  unread(): { read: number; all: number } {
    return this.db.prepare("SELECT count(fields) AS read, count(*) AS [all] FROM rec WHERE gone = 0 AND kind = 'vouchers'").get() as { read: number; all: number };
  }

  /** What was learned, WITHOUT names, numbers or amounts, so it can be sent to someone. */
  report(): string {
    const ev = this.events();
    const out: string[] = ["Tally monitor report. No names, voucher numbers or amounts from Tally are in this file; your own notes are.", `Looks: ${this.round}. Vouchers read in full: ${this.unread().read} of ${this.unread().all}.`];
    const first = this.db.prepare("SELECT min(read_at) FROM rec WHERE gone = 0 AND kind IN ('vouchers','ledgers') AND read_at <> ''").pluck().get() as string | null;
    out.push(`Every record read so far was last checked after ${first ?? "-"}.`, "", "PROBLEMS A SYNC MUST HANDLE");
    const problems = new Map<string, string[]>();
    const add = (w: string, ref: string): void => { problems.set(w, [...(problems.get(w) ?? []), ref]); };
    for (const e of ev) {
      if (e.type === "problem") add(`${e.kind}: ${String(e.detail["what"])}${Array.isArray(e.detail["fields"]) ? ` (${(e.detail["fields"] as string[]).join(", ")})` : ""}`, `AlterID ${String(e.detail["alter"] ?? "-")}`);
      if (e.type === "balance" && e.detail["ledger"] === true && e.round < this.round) {
        // A voucher saved between the lists and the balances is only seen in the next look, so one more look counts.
        const why = ev.some((x) => x.id > Number(e.detail["since"]) && x.round <= e.round + 1 && (x.type.startsWith("many") || x.detail["unknownBefore"] === true || (x.type !== "balance" && ((x.detail["ledgers"] as string[] | undefined)?.includes(e.key) === true || (x.kind === "ledgers" && x.detail["name"] === e.key)))));
        if (!why) add("a ledger balance changed and no recorded change explains it", `event ${e.id}`);
      }
    }
    if (problems.size === 0) out.push("  none seen");
    for (const [w, refs] of problems) out.push(`  ${refs.length} x ${w}   e.g. ${refs.slice(0, 3).join(", ")}`);

    out.push("", "WHAT HAPPENED (count by kind)");
    const counts = new Map<string, number>();
    for (const e of ev) if (e.type !== "note" && e.type !== "problem") counts.set(`${e.kind}: ${e.type}`, (counts.get(`${e.kind}: ${e.type}`) ?? 0) + 1);
    for (const [k, n] of [...counts].sort()) out.push(`  ${k}: ${n}`);

    out.push("", "FIELDS THAT CHANGED (* = the app does not read this field)");
    const fields = new Map<string, number>();
    for (const e of ev) {
      const spec = ENTITY_SPECS[e.kind as EntityName] as EntitySpec | undefined;
      if (spec === undefined || typeof e.detail["diff"] !== "object") continue;
      const app = appReads(spec);
      for (const p of new Set(Object.keys(e.detail["diff"] as object).map(plain))) { const k = `${e.kind}.${p}${app.has(p) ? "" : " *"}`; fields.set(k, (fields.get(k) ?? 0) + 1); }
    }
    for (const [k, n] of [...fields].sort()) out.push(`  ${k}: ${n}`);

    out.push("", "FIELDS WITH DATA IN TALLY THAT THE APP DOES NOT READ");
    for (const k of ENTITY_ORDER) {
      const app = appReads(ENTITY_SPECS[k]);
      const un = (this.db.prepare("SELECT path FROM field WHERE kind = ? AND filled = 1 ORDER BY path").pluck().all(k) as string[]).filter((p) => !app.has(p));
      if (un.length > 0) out.push(`  ${k} (${un.length}): ${un.join(", ")}`);
    }

    out.push("", "TIMELINE (last 300)");
    for (const e of ev.filter((x) => x.type !== "problem").slice(-300)) {
      const d = e.detail;
      const alter = d["alterBefore"] !== undefined ? ` AlterID ${String(d["alterBefore"])} -> ${String(d["alter"])}` : d["alter"] !== undefined ? ` AlterID ${String(d["alter"])}` : "";
      const more = e.type === "note" ? ` ${String(d["text"])}`
        : e.type.startsWith("many") ? ` ${String(d["count"])} of ${String(d["of"])}, dates ${JSON.stringify(d["dates"])}, still listed ${JSON.stringify(d["datesLeft"])}`
        : typeof d["diff"] === "object" ? ` fields: ${[...new Set(Object.keys(d["diff"] as object).map(plain))].join(", ") || "none (saved without a change)"}` : "";
      // The end of the GUID tells two records apart and says nothing about them.
      const id = e.kind === "balance" || e.key === "" ? "" : ` …${e.key.slice(-8)}`;
      out.push(`  ${e.at.slice(0, 19)} [${e.round}] ${e.type} ${e.kind}${id}${alter}${more}`);
    }
    return `${out.join("\n")}\n`;
  }

  close(): void { this.db.close(); }
}

const ledgersOf = (f: Fields): string[] => [...new Set(Object.entries(f).filter(([k]) => LINE_LEDGER.test(k)).map(([, v]) => v))];
const title = (kind: string, f: Fields): Record<string, string> =>
  kind === VOUCHERS || kind === "purchase_orders" ? { type: f["VOUCHERTYPENAME"] ?? "", number: f["VOUCHERNUMBER"] ?? "", date: f["DATE"] ?? "" } : { name: f["NAME"] || f["@NAME"] || "" };

/** One change with its values, for the person at the computer. */
export function describe(e: Event): string {
  const d = e.detail;
  const who = [d["type"], d["number"], d["date"], d["name"]].filter((x) => typeof x === "string" && x !== "").join(" ") || e.key;
  const head = `${e.at.slice(11, 19)}  ${e.type.toUpperCase()}  ${e.kind}  ${who}`;
  if (e.type === "note") return `${e.at.slice(11, 19)}  NOTE  ${String(d["text"])}`;
  if (e.type === "problem") return `${head}\n      !! ${String(d["what"])}`;
  if (e.type.startsWith("many")) return `${head}  ${String(d["count"])} of ${String(d["of"])}: a change of period or a restore?`;
  if (e.type === "balance") return `${head}  ${String(d["before"])} -> ${String(d["after"])}`;
  const alter = d["alterBefore"] !== undefined ? `  AlterID ${String(d["alterBefore"])} -> ${String(d["alter"])}` : `  AlterID ${String(d["alter"])}`;
  const cut = (v: unknown): string => (v === null ? "-" : String(v).slice(0, 80));
  const lines = typeof d["diff"] === "object" ? Object.entries(d["diff"] as Record<string, [string | null, string | null]>).slice(0, 30).map(([k, [a, b]]) => `\n      ${k}: ${cut(a)} -> ${cut(b)}`).join("") : "";
  return `${head}${alter}${d["unknownBefore"] === true ? "  (not read in full before, so the old values are not known)" : ""}${typeof d["diff"] === "object" && lines === "" ? "  (saved without a change)" : lines}`;
}

/** Changes that are worth trying in a copy, because a sync can get each of them wrong. */
export const TRY = [
  "narration only", "amount", "open and save without a change", "date", "voucher number", "cancel (Alt+X)", "delete the newest voucher (Alt+D)", "a new voucher right after that",
  "delete an old voucher", "rename a ledger that has vouchers", "opening balance of a ledger", "delete an unused ledger", "period to one month (Alt+F2), then back to the full year",
  "backup, one new voucher, restore the backup, one new voucher",
];

async function main(): Promise<void> {
  const args = process.argv.slice(2).filter((a) => a !== "--");
  const allFields = args.includes("--all-fields");
  const [company, from = "20260401", to = "20270331", port = "9000"] = args.filter((a) => !a.startsWith("--"));
  if (company === undefined) throw new Error('Usage: npm run tally:monitor -- "Company name" 20260401 20270331 [--all-fields]');
  const dir = join("plan0-out", `monitor-${company.replace(/[^A-Za-z0-9]+/g, "-")}`);
  mkdirSync(dir, { recursive: true });
  const say = (s: string): void => { console.log(s); appendFileSync(join(dir, "changes.txt"), `${s}\n`); };
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  console.log(`Watching ${company}. This tool only reads. Quit TallySync first, so Tally gets one question at a time.`);
  if (allFields) {
    const a = await rl.question("\n--all-fields asks for fields that were never asked before. Some fields have CRASHED Tally (D64).\nOnly for a separate copy, with no unsaved work in Tally. Type COPY to go on: ");
    if (a.trim() !== "COPY") { rl.close(); console.log("Stopped."); return; }
  }
  let stop = false;
  let wake: () => void = () => undefined;
  const rest = (ms: number, canWake = false): Promise<void> => new Promise((r) => {
    if (stop) return r();
    const t = setTimeout(r, ms);
    const go = (): void => { clearTimeout(t); r(); };
    wake = () => { if (canWake || stop) go(); };
  });
  const client = new TallyClient({ host: "127.0.0.1", port: Number(port), timeoutMs: 60_000 });
  let pause = 0;
  let busy = 0;
  const send: Send = async (xml) => {
    await rest(pause);
    if (stop) throw new Stopped();
    const t0 = Date.now();
    const text = await client.send(xml);
    const ms = Date.now() - t0;
    busy += ms;
    // D68: at least 1.5 s between requests, twice as long as Tally worked, and ten minutes after a very slow answer.
    pause = ms > 10_000 ? 600_000 : Math.max(1500, ms * 2);
    if (ms > 10_000) console.log(`Tally needed ${Math.round(ms / 1000)} s for one answer. Leaving it alone for 10 minutes.`);
    return text;
  };
  const m = new Monitor({ send, db: join(dir, "state.db"), company, from, to, allFields, oldReads: 10, say });
  const save = (): void => writeFileSync(join(dir, "report.txt"), m.report());
  const finish = (): void => { stop = true; wake(); };
  rl.on("line", (l) => {
    const t = l.trim();
    if (t === "q") return finish();
    if (t === "?") return console.log(TRY.map((s) => `  - ${s}`).join("\n"));
    if (t !== "") m.note(t);
    wake();
  });
  rl.on("close", finish);
  console.log("Work in Tally as usual. Type what you did and press Enter to note it; ? = changes worth trying in a copy; q = stop.\nThe first look takes a while.");
  while (!stop) {
    busy = 0;
    try {
      await m.look();
      const u = m.unread();
      console.log(`${new Date().toTimeString().slice(0, 8)}  looked at everything; ${u.read} of ${u.all} vouchers read in full`);
    } catch (e) {
      if (e instanceof Stopped) break;
      if (e instanceof TallyTimeout) {
        // Asking again could make a hanging Tally worse (D65).
        console.log("Tally did not answer for 60 s. Stopped. Look for an error window in Tally, then start again: nothing is lost.");
        process.exitCode = 1;
        break;
      }
      say(`Could not read Tally: ${e instanceof Error ? e.message : "unknown"}. Trying again in a minute.`);
      pause = Math.max(pause, 60_000);
    }
    save();
    await rest(Math.max(20_000, busy * 3), true);
  }
  save();
  m.close();
  rl.close();
  console.log(`\nTo send: ${join(dir, "report.txt")}\nKeep private (names and amounts): changes.txt and state.db in the same folder.`);
}

// The tests import this file; only a person starting it runs it.
if (process.env["VITEST"] === undefined) {
  main().catch((e: unknown) => {
    console.error(e instanceof Error ? e.message : e);
    process.exitCode = 1;
  });
}

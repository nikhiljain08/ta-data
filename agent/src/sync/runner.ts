import type { AgentConfig } from "../config/defaults";
import type { Governor, Mode } from "../sched/governor";
import type { TallyClient } from "../tally/client";
import type { EntityName } from "../tally/entities";
import { parseGroupSummary, parseStockSummary, type StockClosing } from "../tally/balances";
import { TallyParseError, TallyQuarantined, TallyTimeout } from "../tally/errors";
import { parseEntity, type EntityRecord } from "../tally/parse";
import { buildCollectionRequest, buildReportRequest } from "../tally/requests";
import { parseDate } from "../tally/values";
import { windowKey, type Window } from "./planner";
import { dayBefore } from "./stock-dates";
import type { SyncStore } from "./store";

/** What a sync run is about: one kind of record, the balances read from Tally's reports, or the look for vouchers deleted in Tally. */
export type SyncPart = EntityName | "balances" | "deleted_vouchers";
export type Batch = { company_guid: string; entity: EntityName; records: EntityRecord[]; max_alter_id: number };

export interface BalanceRefresh {
  /** Keyed by "<group>\u0000<ledger name>". A ledger Tally does not list has no balance. */
  ledgers: Map<string, { opening: number | string; closing: number | string }>;
  /** The ledger groups that were read. A ledger in one of them that Tally does not list has a zero balance. */
  groups: string[];
  /** null: stock was not part of this refresh. */
  stock: Map<string, StockClosing> | null;
}

/** Every voucher Tally answered with, and the days they span: Tally serves the period loaded in it, so nothing is known about other days. */
export interface VoucherList {
  /** GUID to AlterID. */
  guids: ReadonlyMap<string, number>;
  /** YYYYMMDD, both included. null: no voucher at all, so nothing can be said about any day. */
  span: { from: string; to: string } | null;
  /** How long Tally took. */
  ms: number;
}

export interface RunnerDeps {
  tally: Pick<TallyClient, "send">;
  governor: Governor;
  store: SyncStore;
  sink: (batch: Batch) => Promise<void>;
  /** Records of a window that could not be read, by natural key ("" when even that is missing). They are not in any batch. */
  onSkipped?: (guid: string, entity: EntityName, keys: string[]) => void;
  cfg: AgentConfig;
  guidOf: (company: string) => string;
  /** Milliseconds, for the quarantine. Defaults to Date.now. */
  now?: () => number;
}

/** After this many timeouts inside one window the whole window is quarantined. */
const MAX_TIMEOUTS = 3;
/** How long a timed-out request is left alone (unless the agent restarts). */
export const QUARANTINE_MS = 30 * 60 * 1000;

const toDate = (s: string): Date => new Date(Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8)));
const fmt = (d: Date): string => d.toISOString().slice(0, 10).replaceAll("-", "");

export class Runner {
  private readonly quarantine = new Map<string, number>();
  /** Records dropped so far, per window in progress. */
  private readonly dropped = new Map<string, Set<string>>();
  /** Tally's answer time of the last Group Summary request. */
  private lastMs = 0;

  constructor(private readonly d: RunnerDeps) {}

  private now(): number {
    return (this.d.now ?? Date.now)();
  }

  private checkQuarantine(key: string): void {
    const until = this.quarantine.get(key);
    if (until === undefined) return;
    if (until > this.now()) throw new TallyQuarantined("this request timed out earlier and is paused for a while");
    this.quarantine.delete(key);
  }

  /** One request through the governor. The time returned is Tally's own answer time, not the governor's rest before it. */
  private async send(xml: string, mode: Mode): Promise<[string, number]> {
    let ms = 0;
    const text = await this.d.governor.run(async () => {
      const t0 = this.now();
      try {
        return await this.d.tally.send(xml);
      } finally {
        ms = this.now() - t0;
      }
    }, mode);
    return [text, ms];
  }

  /** After a very slow answer, leave this work alone for a while instead of asking again at once. The answer itself is still used. */
  private coolOff(key: string, ms: number): void {
    if (ms < this.d.cfg.coolOffMs) return;
    this.quarantine.set(key, this.now() + this.d.cfg.coolOffWaitMs);
    throw new TallyQuarantined(`Tally took ${Math.round(ms / 1000)} s to answer, so this work is paused for a while`);
  }

  private strike(key: string, e: unknown): never {
    this.quarantine.set(key, this.now() + QUARANTINE_MS);
    throw e;
  }

  /** True when Tally was read to the end of the window, false when the window was already done and nothing was asked. */
  async runWindow(w: Window, mode: Mode): Promise<boolean> {
    const key = windowKey(w);
    this.dropped.set(key, new Set());
    try {
      return await this.readWindow(w, mode);
    } finally {
      // Also when the window failed: slices already stored are not asked for again, so what they dropped must be told now.
      const keys = [...(this.dropped.get(key) ?? [])];
      this.dropped.delete(key);
      if (keys.length > 0) this.d.onSkipped?.(this.d.guidOf(w.company), w.entity, keys);
    }
  }

  private parse(entity: EntityName, text: string, key: string): AsyncGenerator<EntityRecord> {
    return parseEntity(entity, (async function* () { yield Buffer.from(text, "utf8"); })(), {
      onSkip: (s) => {
        if (s.scope === "record") this.dropped.get(key)?.add(s.key ?? "");
      },
    });
  }

  private async readWindow(w: Window, mode: Mode): Promise<boolean> {
    // A steady poll runs the window again, asking only for what changed since its checkpoint.
    if (mode === "initial" && this.d.store.isDone(w)) return false;
    const size = mode === "initial" ? this.d.cfg.uploadBatch : this.d.cfg.steadyUploadBatch;
    const guid = this.d.guidOf(w.company);
    let maxAlter = 0;
    let held: EntityRecord[] | null = null;
    let buf: EntityRecord[] = [];
    // Hold one batch back: only the last one of the window carries max_alter_id.
    const ascending = this.d.cfg.sliceStart > 0 && w.entity !== "companies";
    const flush = async (last: boolean): Promise<void> => {
      if (held !== null) {
        const batch: EntityRecord[] = held;
        await this.d.sink({ company_guid: guid, entity: w.entity, records: batch, max_alter_id: last && buf.length === 0 ? maxAlter : 0 });
        // Sliced records come in ascending AlterID order, so a stored batch means everything up to its top is stored:
        // a stop or a slow answer later resumes here instead of from the start.
        if (ascending) this.d.store.setCursor(w, batch.reduce((m, r) => (typeof r["alter_id"] === "number" ? Math.max(m, r["alter_id"]) : m), 0));
      }
      held = null;
    };
    for await (const rec of this.withBalances(w, mode)) {
      if (typeof rec["alter_id"] === "number") maxAlter = Math.max(maxAlter, rec["alter_id"]);
      buf.push(rec);
      if (buf.length === size) {
        await flush(false);
        held = buf;
        buf = [];
      }
    }
    if (buf.length > 0) {
      await flush(false);
      held = buf;
      buf = [];
    }
    await flush(true);
    // Only now, with every batch accepted, is the window safe to skip next time.
    this.d.store.markDone(w, maxAlter);
    return true;
  }

  private async *records(w: Window, mode: Mode, top: Window = w, strikes = { n: 0 }): AsyncGenerator<EntityRecord> {
    const key = windowKey(top);
    this.checkQuarantine(key);
    if (this.d.cfg.sliceStart > 0 && w.entity !== "companies") {
      yield* this.sliced(w, mode, key);
      return;
    }
    let text: string;
    try {
      text = await this.exportText(w, mode);
    } catch (e) {
      if (!(e instanceof TallyTimeout)) throw e;
      // Never send the same request again right away, and never more than a few timeouts per window.
      strikes.n++;
      const halves = splitWindow(w);
      if (halves === null || strikes.n >= MAX_TIMEOUTS) this.strike(key, e);
      // A smaller date range is the only way to ask Tally for fewer records.
      for (const h of halves) yield* this.records(h, mode, top, strikes);
      return;
    }
    yield* this.parse(w.entity, text, key);
  }

  /**
   * Never ask Tally for a whole entity at once: it handles one request at a time and a big one freezes its window.
   * First a light request for only the AlterIDs, then small slices by AlterID range. A slice grows while Tally
   * answers fast and shrinks when it is slow. A timeout is never retried: the window is paused (strike).
   */
  private async *sliced(w: Window, mode: Mode, key: string): AsyncGenerator<EntityRecord> {
    const { fastMs, slowMs, maxRecords, sliceStart } = this.d.cfg;
    const timed = async (xml: string): Promise<[string, number]> => {
      try {
        return await this.send(xml, mode);
      } catch (e) {
        if (e instanceof TallyTimeout) this.strike(key, e);
        throw e;
      }
    };
    const since = this.d.store.checkpoint(w.company, w.entity);
    const idsXml = buildCollectionRequest(w.entity, { company: w.company, fromDate: w.from, toDate: w.to, idsOnly: true, alter: since > 0 ? { from: since + 1, to: Number.MAX_SAFE_INTEGER } : undefined });
    const [idsText, idsMs] = await timed(idsXml);
    const ids = [...new Set([...idsText.matchAll(/<ALTERID\b[^>]*>\s*(\d+)\s*<\/ALTERID\s*>/gi)].map((m) => Number(m[1])))].sort((x, y) => x - y);
    // The ids answer is already in hand and a restart would ask for it again (the slowest request of all), so rest after it, not instead of it.
    if (idsMs >= this.d.cfg.coolOffMs) this.quarantine.set(key, this.now() + this.d.cfg.coolOffWaitMs);
    let size = sliceStart;
    for (let i = 0; i < ids.length; ) {
      const from = ids[i] as number;
      const to = ids[Math.min(i + size, ids.length) - 1] as number;
      const xml = buildCollectionRequest(w.entity, { company: w.company, fromDate: w.from, toDate: w.to, alter: { from, to } });
      const [text, ms] = await timed(xml);
      const got: EntityRecord[] = [];
      for await (const r of this.parse(w.entity, text, key)) got.push(r);
      got.sort((a, b) => Number(a["alter_id"] ?? 0) - Number(b["alter_id"] ?? 0));
      yield* got;
      this.coolOff(key, ms);
      i += size;
      size = ms <= fastMs ? Math.min(size * 2, maxRecords) : ms >= slowMs ? Math.max(Math.floor(size / 2), 1) : size;
    }
  }

  /** Ledgers get their balances from Tally's Group Summary reports; asking a Ledger collection for them crashes Tally (D64). */
  private async *withBalances(w: Window, mode: Mode): AsyncGenerator<EntityRecord> {
    if (w.entity === "stock_items" && w.booksFrom !== undefined && w.asOf !== undefined) {
      yield* this.withStock(w, mode);
      return;
    }
    if (w.entity !== "ledgers" || w.booksFrom === undefined || w.asOf === undefined) {
      yield* this.records(w, mode);
      return;
    }
    const ledgers: EntityRecord[] = [];
    for await (const r of this.records(w, mode)) ledgers.push(r);
    const groups = [...new Set(ledgers.map((r) => r["parent"]).filter((p): p is string => typeof p === "string" && p !== ""))];
    const opening = dayBefore(w.booksFrom);
    const closing = new Map<string, Map<string, number | string>>();
    const opens = new Map<string, Map<string, number | string>>();
    for (const g of groups) {
      closing.set(g, await this.groupSummary(w, g, w.booksFrom, w.asOf, mode));
      opens.set(g, await this.groupSummary(w, g, opening, opening, mode));
    }
    for (const r of ledgers) {
      const g = typeof r["parent"] === "string" ? r["parent"] : "";
      const name = typeof r["name"] === "string" ? r["name"] : "";
      r["closing_balance"] = closing.get(g)?.get(name) ?? 0;
      r["opening_balance"] = opens.get(g)?.get(name) ?? 0;
      yield r;
    }
  }

  /**
   * Re-reads Tally's own balances without re-reading any master: a voucher moves balances and stock without touching the
   * ledger or item record, so the record-by-record sync alone would leave them stale. Reads only, one request at a time.
   */
  async refreshBalances(company: string, booksFrom: string, asOf: string, groups: string[], includeStock: boolean, mode: Mode): Promise<BalanceRefresh> {
    const w: Window = { company, entity: "ledgers", booksFrom, asOf };
    const opening = dayBefore(booksFrom);
    const ledgers = new Map<string, { opening: number | string; closing: number | string }>();
    const pause = `${company}|balances`;
    this.checkQuarantine(pause);
    for (const g of groups) {
      const closing = await this.groupSummary(w, g, booksFrom, asOf, mode);
      this.coolOff(pause, this.lastMs);
      const opens = await this.groupSummary(w, g, opening, opening, mode);
      this.coolOff(pause, this.lastMs);
      for (const [name, c] of closing) ledgers.set(`${g}\u0000${name}`, { opening: opens.get(name) ?? 0, closing: c });
      for (const [name, o] of opens) if (!closing.has(name)) ledgers.set(`${g}\u0000${name}`, { opening: o, closing: 0 });
    }
    if (!includeStock) return { ledgers, groups, stock: null };
    const key = `${company}|stock_summary|${booksFrom}|${asOf}`;
    this.checkQuarantine(key);
    let stock: Map<string, StockClosing>;
    try {
      const xml = buildReportRequest("Stock Summary", company, booksFrom, asOf);
      const [text, ms] = await this.send(xml, mode);
      stock = parseStockSummary(text);
      this.coolOff(pause, ms);
    } catch (e) {
      if (e instanceof TallyTimeout) this.strike(key, e);
      throw e;
    }
    return { ledgers, groups, stock };
  }

  /**
   * Tally's Stock Summary as it was at the end of a past day (D85). For the opening stock that is the day before the books start, asked
   * for the way the ledgers' opening balances are. A very slow answer is still used; the next one then waits.
   */
  async stockAsOf(company: string, booksFrom: string, date: string, mode: Mode): Promise<Map<string, StockClosing>> {
    const key = `${company}|stock_history`;
    this.checkQuarantine(key);
    try {
      const [text, ms] = await this.send(buildReportRequest("Stock Summary", company, date < booksFrom ? date : booksFrom, date), mode);
      if (ms >= this.d.cfg.coolOffMs) this.quarantine.set(key, this.now() + this.d.cfg.coolOffWaitMs);
      return parseStockSummary(text);
    } catch (e) {
      if (e instanceof TallyTimeout) this.strike(key, e);
      throw e;
    }
  }

  /**
   * GUID, AlterID and date of every voucher Tally has now (D86). A GUID stays when a voucher is changed, renumbered or moved, so one that is not
   * listed is deleted. An answer that is cut off or has a voucher without one of them is refused whole: a gap would look like a deletion.
   */
  async voucherList(company: string, mode: Mode): Promise<VoucherList> {
    const key = `${company}|voucher_list`;
    this.checkQuarantine(key);
    let text: string;
    let ms: number;
    try {
      [text, ms] = await this.send(buildCollectionRequest("vouchers", { company, listOnly: true }), mode);
    } catch (e) {
      if (e instanceof TallyTimeout) this.strike(key, e);
      throw e;
    }
    if (!/<\/ENVELOPE\s*>\s*$/i.test(text)) throw new TallyParseError("the voucher list is cut off");
    const guids = new Map<string, number>();
    let from = "";
    let to = "";
    for (const m of text.matchAll(/<VOUCHER(?:\s[^>]*)?>([\s\S]*?)<\/VOUCHER\s*>/gi)) {
      const body = m[1] as string;
      const guid = /<GUID\b[^>]*>([^<]*)</i.exec(body)?.[1]?.trim() ?? "";
      const day = /<DATE\b[^>]*>([^<]*)</i.exec(body)?.[1] ?? "";
      const alter = /<ALTERID\b[^>]*>\s*(\d+)\s*</i.exec(body)?.[1];
      if (guid === "" || day.trim() === "" || alter === undefined) throw new TallyParseError("a voucher in the list has no GUID, AlterID or date");
      const d = parseDate(day);
      guids.set(guid, Number(alter));
      if (from === "" || d < from) from = d;
      if (d > to) to = d;
    }
    if (guids.size === 0 && /<VOUCHER\b/i.test(text)) throw new TallyParseError("the voucher list could not be read");
    return { guids, span: from === "" ? null : { from, to }, ms };
  }

  /**
   * Reads single vouchers again by AlterID (D87), a small slice at a time. A slice never spans more AlterIDs than a slice may have records,
   * so a few wanted vouchers far apart never bring the thousands between them. `store` gets the records of one slice and the ids it covers.
   */
  async readVouchers(company: string, ids: readonly number[], store: (part: { entity: EntityName; records: EntityRecord[] }[], ids: number[]) => Promise<void>, mode: Mode): Promise<void> {
    const { fastMs, slowMs, maxRecords, coolOffMs, coolOffWaitMs } = this.d.cfg;
    const key = `${company}|lost_vouchers`;
    this.checkQuarantine(key);
    const wanted = [...ids].sort((a, b) => a - b);
    let size = Math.max(1, this.d.cfg.sliceStart);
    for (let i = 0; i < wanted.length; ) {
      const from = wanted[i] as number;
      let end = i + 1;
      while (end < wanted.length && end - i < size && (wanted[end] as number) - from < maxRecords) end++;
      const part = wanted.slice(i, end);
      const alter = { from, to: part[part.length - 1] as number };
      const read = async (entity: EntityName): Promise<[EntityRecord[], number]> => {
        this.dropped.set(key, new Set());
        try {
          const [text, ms] = await this.send(buildCollectionRequest(entity, { company, alter }), mode);
          const got: EntityRecord[] = [];
          for await (const r of this.parse(entity, text, key)) if (typeof r["alter_id"] === "number" && part.includes(r["alter_id"])) got.push(r);
          const bad = [...(this.dropped.get(key) ?? [])];
          if (bad.length > 0) this.d.onSkipped?.(this.d.guidOf(company), entity, bad);
          return [got, ms];
        } catch (e) {
          if (e instanceof TallyTimeout) this.strike(key, e);
          throw e;
        } finally {
          this.dropped.delete(key);
        }
      };
      const [vouchers, ms] = await read("vouchers");
      const out: { entity: EntityName; records: EntityRecord[] }[] = [{ entity: "vouchers", records: vouchers }];
      if (vouchers.some((r) => r["voucher_type"] === "Purchase Order")) out.push({ entity: "purchase_orders", records: (await read("purchase_orders"))[0] });
      await store(out, part);
      if (ms >= coolOffMs) {
        this.quarantine.set(key, this.now() + coolOffWaitMs);
        return;
      }
      i = end;
      size = ms <= fastMs ? Math.min(size * 2, maxRecords) : ms >= slowMs ? Math.max(Math.floor(size / 2), 1) : size;
    }
  }

  /** Stock items get quantity, value and rate from Tally's Stock Summary report; a stock-item collection that asks for them crashes Tally (D64). */
  private async *withStock(w: Window, mode: Mode): AsyncGenerator<EntityRecord> {
    const items: EntityRecord[] = [];
    for await (const r of this.records(w, mode)) items.push(r);
    if (items.length === 0) return;
    const key = `${w.company}|stock_summary|${w.booksFrom}|${w.asOf}`;
    this.checkQuarantine(key);
    let summary: Map<string, StockClosing>;
    try {
      const xml = buildReportRequest("Stock Summary", w.company, w.booksFrom as string, w.asOf as string);
      summary = parseStockSummary(await this.d.governor.run(() => this.d.tally.send(xml), mode));
    } catch (e) {
      if (e instanceof TallyTimeout) this.strike(key, e);
      throw e;
    }
    for (const r of items) {
      const c = summary.get(typeof r["name"] === "string" ? r["name"] : "");
      r["closing_balance"] = c?.quantity ?? "0";
      r["closing_value"] = c?.value ?? "0";
      r["closing_rate"] = c?.rate ?? "0";
      yield r;
    }
  }

  private async groupSummary(w: Window, group: string, from: string, to: string, mode: Mode): Promise<Map<string, number | string>> {
    const key = `${w.company}|ledger_balances|${group}|${from}|${to}`;
    this.checkQuarantine(key);
    try {
      const xml = buildReportRequest("Group Summary", w.company, from, to, false, group);
      const [text, ms] = await this.send(xml, mode);
      this.lastMs = ms;
      return parseGroupSummary(text);
    } catch (e) {
      if (e instanceof TallyTimeout) this.strike(key, e);
      throw e;
    }
  }

  private exportText(w: Window, mode: Mode): Promise<string> {
    const xml = buildCollectionRequest(w.entity, { company: w.company, fromDate: w.from, toDate: w.to });
    return this.d.governor.run(() => this.d.tally.send(xml), mode);
  }
}

function splitWindow(w: Window): [Window, Window] | null {
  if (w.from === undefined || w.to === undefined || w.from >= w.to) return null;
  const a = toDate(w.from).getTime();
  const b = toDate(w.to).getTime();
  const midMs = a + Math.floor((b - a) / 86_400_000 / 2) * 86_400_000;
  const mid = fmt(new Date(midMs));
  return [
    { ...w, to: mid },
    { ...w, from: fmt(new Date(midMs + 86_400_000)) },
  ];
}

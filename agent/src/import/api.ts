/**
 * The Excel import behind the website (D82): the only code in the agent that writes to Tally (Rule 0, D80).
 * Transport free: web/server.ts does the sign-in, Host and Origin checks and hands the request here.
 */
import { randomBytes } from "node:crypto";
import { problemWorkbook, readWorkbook, resultWorkbook, sampleWorkbook, templateWorkbook, type Read } from "./excel";
import { buildPlan, financialYear, partyOf, total } from "./plan";
import type { RunLog } from "./runlog";
import { samePlan, send } from "./send";
import { listCompanies, readState } from "./state";
import type { Ledger, Plan, Result, Tally, TallyState, Voucher } from "./types";

export const MAX_UPLOAD = 5 * 1024 * 1024;

export type ImportReply = { status: number; json: unknown } | { status: 200; file: { name: string; data: Buffer } };

export interface ImportApi {
  get(action: string): Promise<ImportReply>;
  /** `body` is null when it was larger than MAX_UPLOAD. */
  post(action: string, query: URLSearchParams, body: Buffer | null): Promise<ImportReply>;
  /** True while entries are being sent: the app must not restart. */
  busy(): boolean;
}

export interface ImportDeps {
  tally: Tally;
  log: RunLog;
  /** Why nothing can be sent to Tally now (sync paused), or null. */
  blocked?: () => string | null;
}

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
interface Session { id: string; company: string; file: string; input: Read; state: TallyState; sendAnyway: string[]; sent: boolean }

const readDates = (input: Read): [string, string] => {
  const years = input.vouchers.filter((v) => v.date).map((v) => financialYear(v.date));
  if (!years.length) years.push(new Date().getFullYear());
  return [`${Math.min(...years)}0401`, `${Math.max(...years) + 1}0331`];
};

export function createImportApi(d: ImportDeps): ImportApi {
  let session: Session | undefined;
  const run = { running: false, stop: false, total: 0, results: [] as Result[] };

  /** `id` names the preview the user is looking at: another tab must not swap the file under them. */
  const need = (id?: unknown): Session => {
    if (!session || (id !== undefined && id !== session.id)) throw new HttpError(409, "Choose the file again");
    return session;
  };
  const plan = (s: Session, state = s.state): Plan => buildPlan(s.input, state, d.log.done(), new Set(s.sendAnyway), d.log.unknown());

  function view(s: Session) {
    const p = plan(s);
    const unknown = d.log.unknown();
    const sum = (debit: boolean) => s.input.vouchers.reduce((n, v) => n + v.lines.reduce((m, l) => m + (l.debit === debit ? l.paise : 0), 0), 0);
    return {
      id: s.id, company: s.company, file: s.file, debit: sum(true), credit: sum(false),
      errors: p.errors.map((e) => ({ cell: `${e.sheet} ${e.cell}`, message: e.message })),
      canSend: p.items.filter((i) => i.status !== "skip").length,
      ledgers: p.items.filter((i) => i.kind === "ledger" && i.status !== "skip").length,
      items: p.items.map((i) => {
        const head = { key: i.key, kind: i.kind, status: i.status, reason: i.reason ?? "", unknown: unknown.has(i.key) };
        if (i.kind === "ledger") {
          const l = i.record as Ledger;
          return { ...head, label: l.name, group: l.group, opening: l.openingPaise, date: "", party: "", amount: 0, lines: [] };
        }
        const v = i.record as Voucher;
        return { ...head, label: `${v.type} ${v.number ?? v.ref}`, date: v.date, party: partyOf(v), amount: total(v),
          lines: v.lines.map(({ ledger, paise, debit }) => ({ ledger, paise, debit })) };
      }),
    };
  }

  const label = (r: Result): string => ("name" in r.item.record ? r.item.record.name : `${r.item.record.type} ${r.item.record.number ?? r.item.record.ref}`);
  function progress() {
    const counts: Partial<Record<Result["outcome"], number>> = {};
    for (const r of run.results) counts[r.outcome] = (counts[r.outcome] ?? 0) + 1;
    const unknown = d.log.unknown();
    return {
      running: run.running, total: run.total, done: run.results.length, counts,
      recent: run.results.slice(-8).map((r) => ({ label: label(r), outcome: r.outcome })),
      problems: run.results.filter((r) => r.outcome === "failed" || r.outcome === "unknown" || r.outcome === "not-sent").map((r) => ({
        key: r.item.key, label: label(r), row: `${r.item.kind === "ledger" ? "Ledgers" : "Vouchers"} ${r.item.record.row}`,
        outcome: r.outcome, reason: r.reason ?? "", open: unknown.has(r.item.key),
      })),
    };
  }

  async function startRun(id: unknown, confirm: unknown, sendAnyway: string[]): Promise<void> {
    const s = need(id ?? "");
    const why = d.blocked?.();
    if (why) throw new HttpError(409, why);
    // Claimed before the first await, so a second click cannot start a second run.
    if (run.running || s.sent) throw new HttpError(409, "These entries were already sent. Choose the file again");
    if (confirm !== s.company) throw new HttpError(400, "Type the company name exactly");
    run.running = true;
    try {
      s.sendAnyway = sendAnyway;
      const preview = plan(s);
      if (preview.errors.length) throw new HttpError(400, "Fix the problems in the file first");
      let fresh: Plan;
      try {
        fresh = plan(s, await readState(d.tally, s.company, ...readDates(s.input)));
      } catch {
        throw new HttpError(409, "Could not read the company again. Is it still open? Nothing was sent");
      }
      if (!samePlan(preview, fresh)) throw new HttpError(409, "Tally changed since the check. Nothing was sent. Choose the file again");
      const count = fresh.items.filter((i) => i.status !== "skip").length;
      if (!count) throw new HttpError(400, "There is nothing new to send");
      s.sent = true;
      Object.assign(run, { stop: false, total: fresh.items.length, results: [] });
      void send({ tally: d.tally, log: d.log, company: s.company, items: fresh.items, shouldStop: () => run.stop || !!d.blocked?.(), onResult: (r) => run.results.push(r) })
        .catch((e) => console.error("Run stopped:", e))
        .finally(() => (run.running = false));
    } catch (e) {
      run.running = false;
      throw e;
    }
  }

  const ok = (json: unknown, status = 200): ImportReply => ({ status, json });
  const file = (name: string, data: Buffer): ImportReply => ({ status: 200, file: { name, data } });
  const guarded = async (fn: () => Promise<ImportReply>): Promise<ImportReply> => {
    try {
      return await fn();
    } catch (e) {
      return ok({ error: (e as Error).message }, e instanceof HttpError ? e.status : 502);
    }
  };

  return {
    busy: () => run.running,
    get: (action) =>
      guarded(async () => {
        if (action === "status") {
          const blocked = d.blocked?.() ?? "";
          if (blocked) return ok({ tally: true, companies: [], running: run.running, blocked });
          try {
            return ok({ tally: true, companies: await listCompanies(d.tally), running: run.running, blocked });
          } catch {
            return ok({ tally: false, companies: [], running: run.running, blocked });
          }
        }
        if (action === "run") return ok(progress());
        if (action === "template") return file("template.xlsx", await templateWorkbook());
        if (action === "sample") return file("sample.xlsx", await sampleWorkbook());
        if (action === "problems.xlsx") return file("problems.xlsx", await problemWorkbook(plan(need()).errors));
        if (action === "result.xlsx") return file("result.xlsx", await resultWorkbook(run.results));
        throw new HttpError(404, "Not found");
      }),
    post: (action, query, data) =>
      guarded(async () => {
        if (data === null) throw new HttpError(413, "The file is larger than 5 MB");
        if (action === "check") {
          const company = query.get("company") ?? "";
          if (run.running) throw new HttpError(409, "Entries are being sent");
          const why = d.blocked?.();
          if (why) throw new HttpError(409, why);
          const input = await readWorkbook(data);
          const state = await readState(d.tally, company, ...readDates(input));
          session = { id: randomBytes(16).toString("hex"), company, file: query.get("file") ?? "file.xlsx", input, state, sendAnyway: [], sent: false };
          return ok(view(session));
        }
        const json = (data.length ? JSON.parse(data.toString("utf8")) : {}) as { id?: unknown; sendAnyway?: unknown; confirm?: unknown; key?: unknown; inTally?: unknown };
        const anyway = Array.isArray(json.sendAnyway) ? json.sendAnyway.map(String) : [];
        if (action === "plan") {
          const s = need(json.id ?? "");
          s.sendAnyway = anyway;
          return ok(view(s));
        }
        if (action === "send") {
          await startRun(json.id, json.confirm, anyway);
          return ok(progress(), 202);
        }
        if (action === "stop") return (run.stop = true), ok(progress());
        if (action === "resolve") {
          const key = String(json.key);
          if (run.running || !d.log.unknown().has(key) || typeof json.inTally !== "boolean") throw new HttpError(409, "Nothing to mark");
          d.log.resolve(key, json.inTally);
          return ok(progress());
        }
        throw new HttpError(404, "Not found");
      }),
  };
}

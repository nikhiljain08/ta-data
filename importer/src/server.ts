import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { problemWorkbook, readWorkbook, resultWorkbook, sampleWorkbook, templateWorkbook, type Read } from "./excel";
import { buildPlan, financialYear, partyOf, total } from "./plan";
import type { RunLog } from "./runlog";
import { samePlan, send } from "./send";
import { listCompanies, readState } from "./state";
import type { Ledger, Plan, Result, Tally, TallyState, Voucher } from "./types";

const MAX_BODY = 5 * 1024 * 1024;
const XLSX = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}
interface Session { id: string; company: string; file: string; input: Read; state: TallyState; sendAnyway: string[]; sent: boolean }

export interface ServerDeps { tally: Tally; log: RunLog; port: number; page: string }

async function body(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) {
    size += (c as Buffer).length;
    // Keep reading so the refusal reaches the browser, but store nothing more.
    if (size <= MAX_BODY) chunks.push(c as Buffer);
  }
  if (size > MAX_BODY) throw new HttpError(413, "The file is larger than 5 MB");
  return Buffer.concat(chunks);
}

const readDates = (input: Read): [string, string] => {
  const years = input.vouchers.filter((v) => v.date).map((v) => financialYear(v.date));
  if (!years.length) years.push(new Date().getFullYear());
  return [`${Math.min(...years)}0401`, `${Math.max(...years) + 1}0331`];
};

export async function startServer(d: ServerDeps): Promise<{ url: string; close(): Promise<void> }> {
  const token = randomBytes(32).toString("hex");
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
      void send({ tally: d.tally, log: d.log, company: s.company, items: fresh.items, shouldStop: () => run.stop, onResult: (r) => run.results.push(r) })
        .catch((e) => console.error("Run stopped:", e))
        .finally(() => (run.running = false));
    } catch (e) {
      run.running = false;
      throw e;
    }
  }

  async function route(req: IncomingMessage, res: ServerResponse): Promise<unknown> {
    const port = (server.address() as AddressInfo).port;
    // Stops DNS rebinding: a web page elsewhere cannot use its own name to reach this server.
    if (req.headers.host !== `127.0.0.1:${port}` && req.headers.host !== `localhost:${port}`) throw new HttpError(403, "Forbidden");
    const url = new URL(req.url ?? "/", "http://x");
    const file = (name: string, data: Buffer) => {
      res.writeHead(200, { "Content-Type": XLSX, "Content-Disposition": `attachment; filename="${name}"` }).end(data);
      return undefined;
    };
    if (req.method === "POST") {
      if (req.headers["x-token"] !== token) throw new HttpError(403, "Forbidden");
      const data = await body(req);
      if (url.pathname === "/api/check") {
        const company = url.searchParams.get("company") ?? "";
        if (run.running) throw new HttpError(409, "Entries are being sent");
        const input = await readWorkbook(data);
        const state = await readState(d.tally, company, ...readDates(input));
        session = { id: randomBytes(16).toString("hex"), company, file: url.searchParams.get("file") ?? "file.xlsx", input, state, sendAnyway: [], sent: false };
        return view(session);
      }
      const json = (data.length ? JSON.parse(data.toString("utf8")) : {}) as { id?: unknown; sendAnyway?: unknown; confirm?: unknown; key?: unknown; inTally?: unknown };
      const anyway = Array.isArray(json.sendAnyway) ? json.sendAnyway.map(String) : [];
      if (url.pathname === "/api/plan") {
        const s = need(json.id ?? "");
        s.sendAnyway = anyway;
        return view(s);
      }
      if (url.pathname === "/api/send") {
        await startRun(json.id, json.confirm, anyway);
        res.statusCode = 202;
        return progress();
      }
      if (url.pathname === "/api/stop") return (run.stop = true), progress();
      if (url.pathname === "/api/resolve") {
        const key = String(json.key);
        if (run.running || !d.log.unknown().has(key) || typeof json.inTally !== "boolean") throw new HttpError(409, "Nothing to mark");
        d.log.resolve(key, json.inTally);
        return progress();
      }
    } else {
      if (url.pathname === "/") {
        res.writeHead(200, { "Content-Type": "text/html;charset=utf-8", "X-Frame-Options": "DENY" }).end(readFileSync(d.page, "utf8").replace("__TOKEN__", token));
        return undefined;
      }
      if (url.pathname === "/api/status") {
        try {
          return { tally: true, companies: await listCompanies(d.tally), running: run.running };
        } catch {
          return { tally: false, companies: [], running: run.running };
        }
      }
      if (url.pathname === "/api/run") return progress();
      if (url.pathname === "/api/template") return file("template.xlsx", await templateWorkbook());
      if (url.pathname === "/api/sample") return file("sample.xlsx", await sampleWorkbook());
      if (url.pathname === "/api/problems.xlsx") return file("problems.xlsx", await problemWorkbook(plan(need()).errors));
      if (url.pathname === "/api/result.xlsx") return file("result.xlsx", await resultWorkbook(run.results));
    }
    throw new HttpError(404, "Not found");
  }

  const server = createServer((req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    route(req, res).then(
      (out) => out !== undefined && res.setHeader("Content-Type", "application/json").end(JSON.stringify(out)),
      (e: Error) => {
        req.resume();
        res.writeHead(e instanceof HttpError ? e.status : 502, { "Content-Type": "application/json" }).end(JSON.stringify({ error: e.message }));
      },
    );
  });
  await new Promise<void>((ok, fail) => server.once("error", fail).listen(d.port, "127.0.0.1", ok));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}/`,
    close: () => new Promise<void>((ok) => { server.closeAllConnections(); server.close(() => ok()); }),
  };
}

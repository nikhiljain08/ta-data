import type { Period } from "./period";
import type { OutstandingSide, ReportKind, ReportRequest, Scope } from "./types";
import { reportBySlug } from "./catalog";

export const REPORT_PAGE_SIZE = 50;

interface UrlInput {
  /** Company name from the global switcher; null = all companies. */
  company: string | null;
  period: Period;
  page?: number;
  side?: OutstandingSide;
  format?: "csv";
}

/** The page's data URL (relative to the app's base path). Only parameters the report takes are sent. */
export function reportApiUrl(kind: ReportKind, o: UrlInput): string {
  const q = new URLSearchParams();
  if (o.company) q.set("company", o.company);
  if (reportBySlug(kind)?.hasPeriod) {
    if (o.period.from) q.set("from", o.period.from);
    if (o.period.to) q.set("to", o.period.to);
  }
  if (kind === "outstanding" && o.side) q.set("side", o.side);
  if (o.page && o.page > 0 && o.format !== "csv") q.set("page", String(o.page));
  if (o.format) q.set("format", o.format);
  const s = q.toString();
  return `/api/data/reports/${kind}${s ? `?${s}` : ""}`;
}

/** The query-layer request for a report, from an already-resolved scope. */
export function reportQuery(kind: ReportKind, o: { scope: Scope; period: Period; page?: number; pageSize?: number; side?: OutstandingSide }): ReportRequest {
  if (kind === "trial-balance" || kind === "balance-sheet" || kind === "analytics") return { kind, company: o.scope };
  if (kind === "profit-loss") {
    const r: ReportRequest = { kind, company: o.scope };
    if (o.period.from) r.dateFrom = o.period.from;
    if (o.period.to) r.dateTo = o.period.to;
    return r;
  }
  const req: ReportRequest = { kind, company: o.scope, page: o.page ?? 0, pageSize: o.pageSize ?? REPORT_PAGE_SIZE };
  if (kind === "outstanding") return { ...req, side: o.side ?? "receivable" };
  if (o.period.from) req.dateFrom = o.period.from;
  if (o.period.to) req.dateTo = o.period.to;
  return req;
}

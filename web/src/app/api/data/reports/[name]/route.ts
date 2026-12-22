export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall } from "@/lib/local/client";
import { guard, json, scopeOf } from "@/lib/local/serve";
import { csvFileName } from "@/lib/csv";
import { reportBySlug } from "@/lib/reports/catalog";
import { reportCsv, totalsMatch } from "@/lib/reports/csv";
import { resolvePeriod } from "@/lib/reports/period";
import { REPORT_PAGE_SIZE, reportQuery } from "@/lib/reports/params";
import type { AnalyticsResult, OutstandingSide, RegisterResult, OutstandingResult, ReportResult } from "@/lib/reports/types";

const EXPORT_PAGE = 200;
const EXPORT_MAX_ROWS = 100_000;

const paged = (r: ReportResult): r is RegisterResult | OutstandingResult => r.kind !== "trial-balance" && r.kind !== "profit-loss" && r.kind !== "balance-sheet";

// Reports are computed by the agent's query layer. This route only passes the request through and, for a file, pages through the rows.
export const GET = guard(async (req: NextRequest, { params }: { params: Promise<{ name: string }> }) => {
  const name = (await params).name;
  const info = reportBySlug(name);
  // Analytics is a page's data feed, not a catalog report: no period, no file.
  if (!info && name !== "analytics") return json({ error: "Unknown report" }, 404);
  const { scope } = await scopeOf(req);
  if (scope === null) return json({ error: "Unknown company" }, 404);
  if (!info) return json(await agentCall<AnalyticsResult>("report", reportQuery("analytics", { scope, period: resolvePeriod({ period: "all" }) })));
  const sp = req.nextUrl.searchParams;
  const period = info.hasPeriod ? resolvePeriod({ period: "custom", from: sp.get("from"), to: sp.get("to") }) : resolvePeriod({ period: "all" });
  if (period.error) return json({ error: period.error }, 400);
  const sideParam = sp.get("side");
  if (sideParam !== null && sideParam !== "payable" && sideParam !== "receivable") return json({ error: "side must be receivable or payable" }, 400);
  const side: OutstandingSide = sideParam === "payable" ? "payable" : "receivable";
  const page = Math.max(0, Number.parseInt(sp.get("page") ?? "0", 10) || 0);

  if (sp.get("format") !== "csv") {
    return json(await agentCall<ReportResult>("report", reportQuery(info.slug, { scope, period, page, pageSize: REPORT_PAGE_SIZE, side })));
  }

  const first = await agentCall<ReportResult>("report", reportQuery(info.slug, { scope, period, page: 0, pageSize: EXPORT_PAGE, side }));
  if (paged(first) && first.total > EXPORT_MAX_ROWS) {
    return json({ error: `Too many rows for one file (${first.total}). Narrow the period or pick one company.` }, 413);
  }
  let full: ReportResult = first;
  if (paged(first)) {
    const rows = [...first.rows];
    for (let p = 1; rows.length < first.total; p++) {
      const next = (await agentCall<ReportResult>("report", reportQuery(info.slug, { scope, period, page: p, pageSize: EXPORT_PAGE, side }))) as RegisterResult | OutstandingResult;
      if (next.rows.length === 0) break;
      rows.push(...next.rows);
    }
    full = { ...first, rows } as ReportResult;
  }
  // The file must add up: the rows written equal the totals printed. A sync that landed mid-export fails here instead of producing a wrong file.
  if (!totalsMatch(full)) return json({ error: "The data changed while the file was being made. Try again." }, 409);
  return new Response(reportCsv(full), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${csvFileName(info.slug)}"`,
      "Cache-Control": "no-store",
    },
  });
});

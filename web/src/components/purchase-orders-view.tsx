"use client";

import Link from "next/link";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Download, Search } from "lucide-react";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { StateBlock } from "@/components/ui/state-block";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePurchaseOrderRows } from "@/hooks/use-stock-po";
import { useUrlState } from "@/hooks/use-url-state";
import { csvFileName, downloadCsv, toCsv } from "@/lib/csv";
import { cn } from "@/lib/utils";
import { pickOne } from "@/lib/url-state";
import { PO_ROW_CAP, PO_FILTERS, PO_SORTS, PO_STATUS_LABEL, filterPo, sortPo, type PoFilter, type PoRow, type PoSort, type PoStatus } from "@/lib/local/po-adapt";

const th = "px-4 py-2 text-[10px] font-medium uppercase text-muted-foreground";

const STATUS_CLASS: Record<PoStatus, string> = {
  cancelled: "bg-danger text-danger-foreground",
  optional: "bg-muted text-muted-foreground",
  billed: "bg-success text-success-foreground",
  "part-billed": "bg-warning text-warning-foreground",
  "not-billed": "bg-muted text-muted-foreground",
};

export function PoStatusChip({ status }: { status: PoStatus }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold", STATUS_CLASS[status])}>{PO_STATUS_LABEL[status]}</span>;
}

export function PoTable({ rows }: { rows: PoRow[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border bg-muted/30">
            <th className={`${th} text-left`}>Order</th>
            <th className={`${th} text-right`}>Date</th>
            <th className={`${th} text-right`}>Due</th>
            <th className={`${th} text-right`}>Items</th>
            <th className={`${th} text-left`}>Status</th>
            <th className={`${th} text-right`}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b border-border/50 last:border-0">
              <td className="px-4 py-2">
                <Link href={`/purchase-order/${r.id}`} className="text-primary hover:underline">{r.number || "(no number)"}</Link>
                <span className="block text-[11px] text-muted-foreground">{r.party || "—"} · {r.company}</span>
              </td>
              <td className="px-4 py-2 text-right text-muted-foreground"><DateText value={r.date} /></td>
              <td className="px-4 py-2 text-right text-muted-foreground"><DateText value={r.dueDate} /></td>
              <td className="num px-4 py-2 text-right">{r.itemCount.toLocaleString("en-IN")}</td>
              <td className="px-4 py-2"><PoStatusChip status={r.status} /></td>
              <td className="px-4 py-2 text-right">
                <Money value={r.amount} />
                {r.currency !== "INR" && <span className="ml-1 text-muted-foreground">{r.currency}</span>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const SORT_LABEL: Record<PoSort, string> = { date: "Latest", due: "Due soonest", amount: "Amount", number: "Number" };
const FILTER_LABEL: Record<PoFilter, string> = { all: "All", pending: "Pending", billed: "Fully billed", cancelled: "Cancelled" };

function Inner() {
  const { data = [], isLoading, isError } = usePurchaseOrderRows();
  const [urlQ, setUrlQ] = useUrlState("q");
  const [urlSort, setUrlSort] = useUrlState("sort");
  const [urlStatus, setUrlStatus] = useUrlState("status");
  const sort = pickOne(urlSort, PO_SORTS, "date");
  const status = pickOne(urlStatus, PO_FILTERS, "all");
  const [q, setQ] = useState(urlQ);
  useEffect(() => {
    if (q === urlQ) return;
    const t = setTimeout(() => setUrlQ(q || null), 250);
    return () => clearTimeout(t);
  }, [q, urlQ, setUrlQ]);

  const rows = useMemo(() => sortPo(filterPo(data, urlQ, status), sort), [data, urlQ, status, sort]);

  const exportCsv = () =>
    downloadCsv(
      csvFileName("purchase-orders"),
      toCsv(["Order", "Company", "Party", "Date", "Due date", "Items", "Status", "Currency", "Amount", "Narration"], rows.map((r) => [r.number, r.company, r.party, r.date, r.dueDate, r.itemCount, PO_STATUS_LABEL[r.status], r.currency, r.amount, r.narration])),
    );

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <PageHeader
        title="Purchase orders"
        subtitle="Orders placed with suppliers"
        actions={
          <Button variant="outline" size="sm" className="gap-1.5" disabled={rows.length === 0} onClick={exportCsv} title="Downloads the rows shown">
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label="Search purchase orders" placeholder="Search number, party, narration…" value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-64 pl-8 text-sm" />
        </div>
        {PO_FILTERS.map((k) => (
          <button key={k} onClick={() => setUrlStatus(k === "all" ? null : k)} aria-pressed={status === k} className={`rounded-full border px-2.5 py-1 text-xs ${status === k ? "border-primary text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
            {FILTER_LABEL[k]}
          </button>
        ))}
        <span className="mx-1 h-4 w-px bg-border" aria-hidden />
        {PO_SORTS.map((k) => (
          <button key={k} onClick={() => setUrlSort(k === "date" ? null : k)} aria-pressed={sort === k} className={`rounded-full border px-2.5 py-1 text-xs ${sort === k ? "border-primary text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
            {SORT_LABEL[k]}
          </button>
        ))}
        <span className="num ml-auto text-xs text-muted-foreground">{rows.length.toLocaleString("en-IN")} {rows.length === 1 ? "order" : "orders"}</span>
      </div>
      {data.length >= PO_ROW_CAP && (
        <p className="mb-4 rounded-lg border border-border bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
          Only the latest {PO_ROW_CAP.toLocaleString("en-IN")} orders are loaded, so search, filters and the export cover those only.
        </p>
      )}
      {isLoading ? (
        <StateBlock kind="loading" />
      ) : isError ? (
        <StateBlock kind="error" />
      ) : rows.length === 0 ? (
        <StateBlock kind="empty" title="No purchase orders found" hint={urlQ || status !== "all" ? "Nothing matches these filters." : "No purchase order is synced for this company yet."} />
      ) : (
        <PoTable rows={rows} />
      )}
    </div>
  );
}

export function PurchaseOrdersView() {
  return (
    <Suspense fallback={null}>
      <Inner />
    </Suspense>
  );
}

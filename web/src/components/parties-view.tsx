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
import { useParties } from "@/hooks/use-tally-data";
import { useUrlState } from "@/hooks/use-url-state";
import { csvFileName, downloadCsv, toCsv } from "@/lib/csv";
import type { PartyRow } from "@/lib/local/party-adapt";

const th = "px-4 py-2 text-[10px] uppercase text-muted-foreground font-medium";

export function PartyTable({ rows, billedLabel }: { rows: PartyRow[]; billedLabel: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card">
      <table className="w-full text-xs">
        <thead>
          <tr className="border-b border-border bg-muted/30">
            <th className={`${th} text-left`}>Name</th>
            <th className={`${th} text-left`}>State</th>
            <th className={`${th} text-right`}>{billedLabel}</th>
            <th className={`${th} text-right`}>Balance</th>
            <th className={`${th} text-right`}>Vouchers</th>
            <th className={`${th} text-right`}>Last voucher</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={`${r.company}-${r.name}`} className="border-b border-border/50 last:border-0">
              <td className="px-4 py-2">
                {r.id === null ? <span className="text-foreground">{r.name}</span> : <Link href={`/ledger/${r.id}`} className="text-primary hover:underline">{r.name}</Link>}
                <span className="block text-[11px] text-muted-foreground">{r.company}{r.gstin ? ` · ${r.gstin}` : ""}</span>
              </td>
              <td className="px-4 py-2 text-muted-foreground">{r.state || "—"}</td>
              <td className="px-4 py-2 text-right">
                <Money value={r.billed} />
                {r.currency !== "INR" && <span className="ml-1 text-muted-foreground">{r.currency}</span>}
              </td>
              <td className="px-4 py-2 text-right">{r.balance === null ? "—" : <Money value={r.balance} mode="drcr" />}</td>
              <td className="num px-4 py-2 text-right">{r.voucherCount.toLocaleString("en-IN")}</td>
              <td className="px-4 py-2 text-right text-muted-foreground"><DateText value={r.lastDate} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

type Sort = "name" | "billed" | "last";

// Amounts compare as exact decimal text through BigInt-free fixed-point padding; no float arithmetic on money.
const sortKey = (v: string) => {
  const [i = "0", f = ""] = v.replace(/^-/, "").split(".");
  return (v.startsWith("-") ? "-" : "+") + i.padStart(20, "0") + f.padEnd(4, "0");
};

function Inner({ kind }: { kind: "customers" | "suppliers" }) {
  const customers = kind === "customers";
  const { data = [], isLoading, isError } = useParties(kind);
  const [urlQ, setUrlQ] = useUrlState("q");
  const [q, setQ] = useState(urlQ);
  const [sort, setSort] = useState<Sort>("name");
  useEffect(() => {
    if (q === urlQ) return;
    const t = setTimeout(() => setUrlQ(q || null), 250);
    return () => clearTimeout(t);
  }, [q, urlQ, setUrlQ]);

  const rows = useMemo(() => {
    const s = urlQ.trim().toLowerCase();
    const f = s ? data.filter((r) => r.name.toLowerCase().includes(s) || r.gstin.toLowerCase().includes(s) || r.state.toLowerCase().includes(s)) : data;
    const out = [...f];
    if (sort === "billed") out.sort((a, b) => (sortKey(b.billed) > sortKey(a.billed) ? 1 : sortKey(b.billed) < sortKey(a.billed) ? -1 : 0));
    else if (sort === "last") out.sort((a, b) => b.lastDate.localeCompare(a.lastDate));
    else out.sort((a, b) => a.name.localeCompare(b.name));
    return out;
  }, [data, urlQ, sort]);

  const title = customers ? "Customers" : "Suppliers";
  const billedLabel = customers ? "Sales" : "Purchases";
  const exportCsv = () =>
    downloadCsv(
      csvFileName(kind),
      toCsv(["Name", "Company", "GSTIN", "State", "Currency", billedLabel, "Balance", "Vouchers", "Last voucher"], rows.map((r) => [r.name, r.company, r.gstin, r.state, r.currency, r.billed, r.balance === null ? "" : r.balance, r.voucherCount, r.lastDate])),
    );

  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <PageHeader
        title={title}
        subtitle={customers ? "Parties on sales vouchers" : "Parties on purchase vouchers"}
        actions={
          <Button variant="outline" size="sm" className="gap-1.5" disabled={rows.length === 0} onClick={exportCsv} title="Downloads the rows shown">
            <Download className="h-3.5 w-3.5" /> Export
          </Button>
        }
      />
      <p className="mb-4 text-xs text-muted-foreground">
        Found from vouchers, not from ledger groups, so totals here can differ from the Dashboard {customers ? "Receivable" : "Payable"}.
      </p>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative">
          <Search aria-hidden className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
          <Input aria-label={`Search ${title.toLowerCase()}`} placeholder={`Search ${title.toLowerCase()}…`} value={q} onChange={(e) => setQ(e.target.value)} className="h-8 w-64 pl-8 text-sm" />
        </div>
        {(["name", "billed", "last"] as const).map((k) => (
          <button key={k} onClick={() => setSort(k)} className={`rounded-full border px-2.5 py-1 text-xs ${sort === k ? "border-primary text-primary" : "border-border text-muted-foreground hover:text-foreground"}`}>
            {k === "name" ? "Name" : k === "billed" ? billedLabel : "Latest"}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted-foreground num">{rows.length.toLocaleString("en-IN")} {rows.length === 1 ? "party" : "parties"}</span>
      </div>
      {isLoading ? <StateBlock kind="loading" /> : isError ? <StateBlock kind="error" /> : rows.length === 0 ? <StateBlock kind="empty" title={`No ${title.toLowerCase()} found`} hint={urlQ ? "Nothing matches this search." : `No ${customers ? "sales" : "purchase"} voucher names a party yet.`} /> : <PartyTable rows={rows} billedLabel={billedLabel} />}
    </div>
  );
}

export function PartiesView({ kind }: { kind: "customers" | "suppliers" }) {
  return (
    <Suspense fallback={null}>
      <Inner kind={kind} />
    </Suspense>
  );
}

"use client";

import { Suspense } from "react";
import { DataList, UrlChips, type Column } from "@/components/data-list";
import { Money } from "@/components/ui/money";
import { PageHeader } from "@/components/ui/page-header";
import { LEDGER_TYPE_KEYS } from "@/lib/local/list-route";

type LedgerRow = { id: number; name: string; parent: string; closing_balance: string; gstin: string; state: string; currency: string; company_name: string };

const TYPES = [{ key: "all", label: "All" }, ...LEDGER_TYPE_KEYS.map((k) => ({ key: k, label: k }))];

const COLUMNS: Column<LedgerRow>[] = [
  { key: "name", header: "Ledger", sortable: true, cell: (r) => r.name },
  { key: "parent", header: "Group", sortable: true, cell: (r) => r.parent },
  {
    key: "closing_balance",
    header: "Closing balance",
    sortable: true,
    firstDir: "desc",
    align: "right",
    cell: (r) => (
      <>
        <Money value={r.closing_balance} mode="drcr" />
        {r.currency !== "INR" && <span className="ml-1 text-muted-foreground">{r.currency}</span>}
      </>
    ),
  },
  { key: "gstin", header: "GSTIN", sortable: true, cell: (r) => r.gstin || "—" },
  { key: "state", header: "State", sortable: true, cell: (r) => r.state || "—" },
  { key: "company", header: "Company", cell: (r) => r.company_name },
];

export default function LedgersPage() {
  return (
    <div className="page-enter flex h-full flex-col">
      <PageHeader title="Ledgers" className="px-4 pt-4 md:px-6" />
      <p className="mx-4 mb-2 text-xs text-muted-foreground md:mx-6">
        The type filters match each ledger's own group. A ledger inside a custom sub-group shows under All only.
      </p>
      <Suspense fallback={null}>
        <DataList<LedgerRow>
          kind="ledgers"
          noun="ledgers"
          columns={COLUMNS}
          filters={<UrlChips param="type" label="Ledger type" options={TYPES} />}
          rowHref={(r) => `/ledger/${r.id}`}
          rowKey={(r) => String(r.id)}
        />
      </Suspense>
    </div>
  );
}

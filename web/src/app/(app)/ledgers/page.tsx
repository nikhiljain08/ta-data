"use client";

import { DataList, UrlChips, type Column } from "@/components/data-list";
import { Money } from "@/components/ui/money";
import { ListPage } from "@/components/ui/list-page";
import { LEDGER_TYPE_KEYS } from "@/lib/local/list-route";

type LedgerRow = { id: number; name: string; parent: string; closing_balance: string; gstin: string; state: string; currency: string; company_name: string };

const TYPES = [{ key: "all", label: "All" }, ...LEDGER_TYPE_KEYS.map((k) => ({ key: k, label: k }))];

const COLUMNS: Column<LedgerRow>[] = [
  { key: "name", header: "Ledger", sortable: true, cell: (r) => r.name },
  { key: "parent", header: "Group", sortable: true, tone: "quiet", cell: (r) => r.parent },
  {
    key: "closing_balance",
    header: "Closing balance",
    sortable: true,
    firstDir: "desc",
    align: "right",
    tone: "strong",
    cell: (r) => (
      <>
        <Money value={r.closing_balance} mode="drcr" />
        {r.currency !== "INR" && <span className="ml-1 font-normal text-muted-foreground">{r.currency}</span>}
      </>
    ),
  },
  { key: "gstin", header: "GSTIN", sortable: true, cell: (r) => <span className="num">{r.gstin || "—"}</span> },
  { key: "state", header: "State", sortable: true, tone: "quiet", cell: (r) => r.state || "—" },
  { key: "company", header: "Company", tone: "quiet", cell: (r) => r.company_name },
];

export default function LedgersPage() {
  return (
    <ListPage title="Ledgers">
      <DataList<LedgerRow>
        kind="ledgers"
        noun="ledgers"
        columns={COLUMNS}
        filters={<UrlChips param="type" label="Ledger type" options={TYPES} />}
        rowHref={(r) => `/ledger/${r.id}`}
        rowKey={(r) => String(r.id)}
      />
    </ListPage>
  );
}

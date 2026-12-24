"use client";

import { AmountCell, DataList, type Column } from "@/components/data-list";
import { DateText } from "@/components/ui/date-text";
import { Money } from "@/components/ui/money";
import { ListPage } from "@/components/ui/list-page";

type PartyRow = {
  id: number | null;
  ledger_id: number | null;
  name: string;
  state: string;
  gstin: string;
  closing_balance: string | null;
  billed: string;
  voucher_count: number;
  last_date: string;
  currency: string;
  company_name: string;
};

export function PartiesView({ kind }: { kind: "customers" | "suppliers" }) {
  const customers = kind === "customers";
  const columns: Column<PartyRow>[] = [
    { key: "name", header: "Name", sortable: true, cell: (r) => r.name },
    { key: "state", header: "State", tone: "quiet", cell: (r) => r.state || "—" },
    { key: "company", header: "Company", tone: "quiet", cell: (r) => r.company_name },
    { key: "balance", header: "Balance", sortable: true, firstDir: "desc", align: "right", cell: (r) => (r.closing_balance === null ? "—" : <Money value={r.closing_balance} mode="drcr" />) },
    { key: "voucher_count", header: "Vouchers", sortable: true, firstDir: "desc", align: "right", cell: (r) => <span className="num">{Number(r.voucher_count).toLocaleString("en-IN")}</span> },
    { key: "last_date", header: "Last voucher", sortable: true, firstDir: "desc", align: "right", tone: "quiet", cell: (r) => <DateText value={r.last_date} /> },
    { key: "billed", header: customers ? "Sales" : "Purchases", sortable: true, firstDir: "desc", align: "right", tone: "strong", cell: (r) => <AmountCell value={r.billed} currency={r.currency} /> },
  ];
  return (
    <ListPage
      title={customers ? "Customers" : "Suppliers"}
      subtitle={customers ? "Parties on sales vouchers" : "Parties on purchase vouchers"}
      note={`Found from vouchers, not from ledger groups, so totals here can differ from the Dashboard ${customers ? "Receivable" : "Payable"}. Credit and debit notes are not netted off the ${customers ? "sales" : "purchase"} figure.`}
    >
      <DataList<PartyRow> kind={kind} noun={customers ? "customers" : "suppliers"} columns={columns} rowHref={(r) => (r.ledger_id === null ? "" : `/ledger/${r.ledger_id}`)} rowKey={(r) => `${r.company_name}-${r.name}`} />
    </ListPage>
  );
}

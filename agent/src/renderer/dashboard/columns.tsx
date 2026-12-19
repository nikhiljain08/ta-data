import type { ReactNode } from "react";
import type { ListKind, Row, Scope } from "../../main/query/types";
import { Marks, date, money, qty, str, text } from "./cells";
import { hrefFor } from "./route";

export interface Col {
  key: string;
  label: string;
  right?: boolean;
  cell: (r: Row, scope: Scope) => ReactNode;
}

const link = (kind: ListKind, field: string) => (r: Row, scope: Scope): ReactNode => (
  <a href={hrefFor({ scope, page: kind, id: Number(r["id"]) })}>{text(r, field)}</a>
);

export const TITLES: Record<ListKind, string> = {
  ledgers: "Ledgers",
  vouchers: "Vouchers",
  "stock-items": "Stock items",
  "purchase-orders": "Purchase orders",
};

export const COLUMNS: Record<ListKind, Col[]> = {
  ledgers: [
    { key: "name", label: "Name", cell: link("ledgers", "name") },
    { key: "parent", label: "Group", cell: (r) => text(r, "parent") },
    { key: "balance", label: "Balance", right: true, cell: (r) => money(r, "balance") },
    { key: "gstin", label: "GSTIN", cell: (r) => text(r, "gstin") },
    { key: "state", label: "State", cell: (r) => text(r, "state") },
  ],
  vouchers: [
    { key: "date", label: "Date", cell: (r) => date(r, "date") },
    { key: "voucher_number", label: "Voucher no", cell: link("vouchers", "voucher_number") },
    { key: "voucher_type", label: "Type", cell: (r) => text(r, "voucher_type") },
    { key: "party_ledger", label: "Party", cell: (r) => text(r, "party_ledger") },
    { key: "amount", label: "Amount", right: true, cell: (r) => money(r, "amount") },
    { key: "status", label: "Status", cell: (r) => <Marks row={r} /> },
  ],
  "stock-items": [
    { key: "name", label: "Name", cell: link("stock-items", "name") },
    { key: "parent", label: "Group", cell: (r) => text(r, "parent") },
    { key: "closing_balance", label: "Quantity", right: true, cell: (r) => `${qty(r, "closing_balance")} ${str(r, "base_units")}`.trim() },
    { key: "closing_rate", label: "Rate", right: true, cell: (r) => money(r, "closing_rate") },
    { key: "closing_value", label: "Value", right: true, cell: (r) => money(r, "closing_value") },
  ],
  "purchase-orders": [
    { key: "voucher_number", label: "PO no", cell: link("purchase-orders", "voucher_number") },
    { key: "date", label: "Date", cell: (r) => date(r, "date") },
    { key: "order_due_date", label: "Due", cell: (r) => date(r, "order_due_date") },
    { key: "party_ledger", label: "Supplier", cell: (r) => text(r, "party_ledger") },
    { key: "amount", label: "Amount", right: true, cell: (r) => money(r, "amount") },
    { key: "pending_qty", label: "Pending qty", right: true, cell: (r) => qty(r, "pending_qty") },
    { key: "status", label: "Status", cell: (r) => <Marks row={r} /> },
  ],
};

export const TOTAL_LABEL: Record<ListKind, string> = {
  ledgers: "",
  vouchers: "Total of all matching vouchers (cancelled and optional left out)",
  "stock-items": "Total stock value of all matching items",
  "purchase-orders": "Total of all matching orders (cancelled and optional left out)",
};

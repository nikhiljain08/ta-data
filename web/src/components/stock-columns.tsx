import { AmountCell, type Column } from "@/components/data-list";
import { stockCellState } from "@/lib/local/stock-adapt";
import { formatQty } from "@/lib/format/quantity";

export type StockListRow = {
  id: number;
  name: string;
  parent: string;
  base_units: string;
  hsn_code: string;
  closing_balance: string;
  closing_rate: string;
  closing_value: string;
  currency: string;
  company_name: string;
  /** The agent has read Tally's Stock Summary for this row's company. */
  stock_synced: boolean;
};

export const STOCK_NOTE = "Shown after the first full sync, from Tally's Stock Summary report.";

const state = (r: StockListRow) => stockCellState({ balance: r.closing_balance, rate: r.closing_rate, value: r.closing_value }, r.stock_synced);
const muted = (text: string) => <span className="font-normal text-muted-foreground">{text}</span>;
const other = (r: StockListRow) => (state(r) === "nil" ? muted("Nil") : muted("Not available yet"));

/** A total is real only when every listed row's company has had its Stock Summary read. */
export const stockTotalsVisible = (rows: StockListRow[]): boolean => rows.length > 0 && rows.every((r) => r.stock_synced);

export const STOCK_COLUMNS: Column<StockListRow>[] = [
  { key: "name", header: "Item", sortable: true, cell: (r) => r.name },
  { key: "parent", header: "Group", sortable: true, tone: "quiet", cell: (r) => r.parent || "—" },
  { key: "company", header: "Company", tone: "quiet", cell: (r) => r.company_name },
  {
    key: "closing_balance",
    header: "Closing quantity",
    sortable: true,
    firstDir: "desc",
    align: "right",
    cell: (r) => (state(r) === "values" ? <span className="num">{formatQty(r.closing_balance)}{r.base_units ? ` ${r.base_units}` : ""}</span> : other(r)),
  },
  { key: "closing_rate", header: "Rate", sortable: true, firstDir: "desc", align: "right", cell: (r) => (state(r) === "values" ? <AmountCell value={r.closing_rate} currency={r.currency} /> : other(r)) },
  { key: "closing_value", header: "Value", sortable: true, firstDir: "desc", align: "right", tone: "strong", cell: (r) => (state(r) === "values" ? <AmountCell value={r.closing_value} currency={r.currency} /> : other(r)) },
];

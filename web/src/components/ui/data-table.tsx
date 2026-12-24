import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface TableColumn<Row> {
  key: string;
  header: string;
  align?: "right";
  /** "quiet" steps back (dates, groups); "strong" is the figure the row is read for. */
  tone?: "quiet" | "strong";
  cell: (row: Row) => ReactNode;
}

/** The white rounded box a table sits in on a tinted panel. Wide tables scroll inside it, never the page. */
export const TABLE_BOX = "overflow-auto rounded-2xl bg-surface print:overflow-visible";
export const TABLE = "w-full border-separate border-spacing-0 text-sm";

export function headClass(c: { align?: "right" }): string {
  return cn("h-12 whitespace-nowrap px-4 text-[13px] font-medium text-muted-foreground", c.align === "right" ? "text-right" : "text-left");
}

export function cellClass(c: { align?: "right"; tone?: "quiet" | "strong" }): string {
  return cn("border-t border-border px-4", c.align === "right" && "text-right", c.tone === "quiet" && "text-muted-foreground", c.tone === "strong" && "font-bold");
}

interface DataTableProps<Row> {
  columns: TableColumn<Row>[];
  rows: Row[];
  rowKey: (row: Row, index: number) => string | number;
  /** One cell per column, in column order. */
  footer?: ReactNode[];
  label: string;
  className?: string;
}

/** A short, complete table for a detail page: no paging, no sorting. */
export function DataTable<Row>({ columns, rows, rowKey, footer, label, className }: DataTableProps<Row>) {
  return (
    <div className={cn("mt-4", TABLE_BOX, className)}>
      <table aria-label={label} className={TABLE}>
        <thead>
          <tr>{columns.map((c) => <th key={c.key} scope="col" className={headClass(c)}>{c.header}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={rowKey(r, i)} className="h-[52px] hover:bg-card">
              {columns.map((c) => <td key={c.key} className={cn(cellClass(c), "py-2")}>{c.cell(r)}</td>)}
            </tr>
          ))}
        </tbody>
        {footer && (
          <tfoot>
            <tr className="h-[52px] font-extrabold">{columns.map((c, i) => <td key={c.key} className={cellClass({ align: c.align })}>{footer[i]}</td>)}</tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

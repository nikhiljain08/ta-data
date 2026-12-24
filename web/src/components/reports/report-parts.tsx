import type { ReactNode } from "react";
import { TABLE, TABLE_BOX } from "@/components/ui/data-table";
import { FigureTile } from "@/components/ui/figure-tile";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { cn } from "@/lib/utils";

export const TH = "whitespace-nowrap px-3 py-3.5 sm:px-4 print:px-2 print:py-1.5 text-[13px] font-medium text-muted-foreground";
export const TD = "border-t border-border px-3 py-3 text-sm sm:px-4 print:px-2 print:py-1.5";
export const NUM = "num text-right whitespace-nowrap";
export const ROW = "transition-colors hover:bg-card";
/** The line a table is read for. */
export const TOTAL = "bg-iris-light font-extrabold text-iris-foreground print:[&>*]:border-t-2 print:[&>*]:border-foreground";
// The tints and pale text of the dark theme would reach the paper; there a report is ink on white.
const ON_PAPER = "print:**:bg-transparent! print:**:text-foreground!";
export const NOTICE_ON_PAPER = "print:border print:bg-transparent! print:text-foreground!";
/** A total on the way to the last one. */
export const SUBTOTAL = "bg-muted font-bold";

/** A report table on its white surface. It scrolls inside itself, by keyboard too, and opens out on paper. */
export function ReportTable({ children, label, width = "min-w-[640px]" }: { children: ReactNode; label: string; width?: string }) {
  return (
    <div role="region" aria-label={`${label}, table`} tabIndex={0} className={cn(TABLE_BOX, ON_PAPER)}>
      <table aria-label={label} className={cn(TABLE, "text-left print:min-w-0 [&>tbody:first-child>tr:first-child>*]:border-t-0", width)}>{children}</table>
    </div>
  );
}

/** A report's table in its panel. On paper the panel is only its content. */
export function ReportPanel({ title, note, action, order, label, children, className }: { title: string; note?: ReactNode; action?: ReactNode; order?: number; label?: string; children: ReactNode; className?: string }) {
  return (
    <Panel order={order} label={label} className={cn("print:bg-transparent print:p-0", className)}>
      <PanelHeader title={title} note={note} action={action} className="mb-4 print:mb-1" />
      {children}
    </Panel>
  );
}

export interface Figure {
  key: string;
  label: string;
  /** Money as the exact string, or a plain count. */
  value: string | number;
  currency?: string;
  note?: string;
}

/** The report's totals up front; the first is the one the report is about. Not printed: the table has them in full. */
export function ReportFigures({ figures }: { figures: Figure[] }) {
  return (
    <div className={cn("grid gap-4 sm:grid-cols-2 print:hidden", figures.length % 3 === 0 && "sm:grid-cols-3")}>
      {figures.map((f, i) => (
        <FigureTile key={f.key} order={i + 1} tone={i === 0 ? "iris" : "plain"} label={f.label} note={f.note} value={typeof f.value === "number" ? <span className="num">{f.value.toLocaleString("en-IN")}</span> : <Money value={f.value} mode="compact" currency={f.currency} />} />
      ))}
    </div>
  );
}

import type { ReactNode, ThHTMLAttributes, TdHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/** A table on its own white surface; it scrolls inside itself. With `label` a keyboard can reach and scroll it. `wide` keeps many columns readable on a phone. */
export function WhiteTable({ children, label, className, dense = false, wide = false }: { children: ReactNode; label?: string; className?: string; dense?: boolean; wide?: boolean }) {
  return (
    <div {...(label ? { tabIndex: 0, role: "region", "aria-label": label } : {})} className={cn("overflow-auto rounded-2xl bg-surface print:overflow-visible", className)}>
      <table className={cn("w-full", dense ? "text-xs" : "text-sm", wide && "min-w-[640px]")}>{children}</table>
    </div>
  );
}

export function WhiteTableHead({ children }: { children: ReactNode }) {
  return <thead className="sticky top-0 z-[1] bg-surface text-left"><tr className="border-b border-border">{children}</tr></thead>;
}

export function Th({ className, ...props }: ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn("whitespace-nowrap px-4 py-3 text-xs font-semibold text-muted-foreground", className)} {...props} />;
}

export function Td({ className, ...props }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-4 py-3 align-middle", className)} {...props} />;
}

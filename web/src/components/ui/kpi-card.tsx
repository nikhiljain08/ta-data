import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  label: string;
  value: ReactNode;
  hint?: string;
  loading?: boolean;
  className?: string;
}

export function KpiCard({ label, value, hint, loading = false, className }: KpiCardProps) {
  if (loading) {
    return (
      <div aria-busy className={cn("rounded-xl border border-border bg-card p-4", className)}>
        <div className="mb-3 h-3 w-20 rounded bg-muted skeleton-shimmer" />
        <div className="mb-2 h-7 w-28 rounded bg-muted skeleton-shimmer" />
        <div className="h-3 w-24 rounded bg-muted skeleton-shimmer" />
      </div>
    );
  }
  return (
    <div className={cn("rounded-xl border border-border bg-card p-4", className)}>
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold leading-none tracking-tight text-foreground">{value}</p>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

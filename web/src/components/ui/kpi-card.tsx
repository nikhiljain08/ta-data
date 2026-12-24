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
      <div aria-busy className={cn("rounded-3xl bg-card p-5", className)}>
        <div className="mb-3 h-3 w-20 rounded bg-muted skeleton-shimmer" />
        <div className="mb-2 h-7 w-28 rounded bg-muted skeleton-shimmer" />
        <div className="h-3 w-24 rounded bg-muted skeleton-shimmer" />
      </div>
    );
  }
  return (
    <div className={cn("rounded-3xl bg-card p-5", className)}>
      <p className="text-sm font-bold text-foreground">{label}</p>
      <p className="mt-2 text-2xl font-extrabold leading-none tracking-tight text-foreground">{value}</p>
      {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

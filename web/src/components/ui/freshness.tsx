import { cn } from "@/lib/utils";
import { formatAgo, freshnessLevel } from "@/lib/format/date";

interface FreshnessProps {
  /** undefined = not known yet; null = never. */
  lastSyncAt: string | null | undefined;
  syncing?: boolean;
  now?: Date;
  className?: string;
}

export function Freshness({ lastSyncAt, syncing = false, now, className }: FreshnessProps) {
  const level = freshnessLevel(lastSyncAt, now);
  const text = syncing
    ? "Syncing…"
    : lastSyncAt === undefined
      ? "Checking…"
      : level === "never"
      ? "Never synced"
      : level === "stale"
        ? `Updated ${formatAgo(lastSyncAt, now)} — may be out of date`
        : `Updated ${formatAgo(lastSyncAt, now)}`;
  const dot = syncing ? "bg-primary motion-safe:animate-pulse" : level === "fresh" ? "bg-[var(--success)]" : level === "stale" ? "bg-[var(--warning)]" : "bg-muted-foreground";
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-muted-foreground", className)}>
      <span aria-hidden className={cn("h-2 w-2 rounded-full", dot)} />
      {text}
    </span>
  );
}

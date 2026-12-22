import { failureText } from "@/lib/agent-text";
import { cn } from "@/lib/utils";
import type { SyncHealth, SyncRun } from "@/lib/domain-types";

const runStatusConfig: Record<SyncRun["status"], { label: string; className: string }> = {
  running: { label: "Running", className: "bg-primary/10 text-primary" },
  completed: { label: "Completed", className: "bg-success text-success" },
  failed: { label: "Failed", className: "bg-danger text-danger" },
  partial: { label: "Partial", className: "bg-warning text-warning" },
};

export function SyncRunStatusBadge({ status, className }: { status: SyncRun["status"]; className?: string }) {
  const config = runStatusConfig[status] ?? runStatusConfig.completed;
  return (
    <span className={cn("inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold", config.className, className)}>
      {status === "running" && <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />}
      {config.label}
    </span>
  );
}

/** One line on how syncing is going. A failure names its cause; one that fixes itself on a later try is a warning, not an alarm. */
export function SyncHealthIndicator({ health, className }: { health: Pick<SyncHealth, "status" | "companies">; className?: string }) {
  const failure = health.companies.find((c) => c.status === "failing")?.lastError ?? null;
  const cause = failure === null ? null : failureText(failure.message);
  const view = {
    healthy: { label: "All synced", tone: "success" },
    degraded: { label: "Data may be out of date", tone: "warning" },
    failing: { label: cause === null ? "Last sync failed" : `Last sync failed: ${cause.text}`, tone: cause?.waiting ? "warning" : "danger" },
    unknown: { label: "Not synced yet", tone: "muted" },
  }[health.status];
  const dot = { success: "bg-[var(--success)]", warning: "bg-[var(--warning)]", danger: "bg-[var(--danger)]", muted: "bg-muted-foreground" }[view.tone];
  const text = { success: "text-success", warning: "text-warning", danger: "text-danger", muted: "text-muted-foreground" }[view.tone];
  return (
    <div role="status" className={cn("flex items-center gap-1.5", className)}>
      <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", dot)} />
      <span className={cn("text-xs font-medium", text)}>{view.label}</span>
    </div>
  );
}

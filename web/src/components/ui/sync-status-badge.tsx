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

const healthConfig: Record<SyncHealth["status"], { label: string; dot: string; text: string }> = {
  healthy: { label: "All systems synced", dot: "bg-[var(--success)]", text: "text-success" },
  degraded: { label: "Sync degraded", dot: "bg-[var(--warning)]", text: "text-warning" },
  failing: { label: "Sync failing", dot: "bg-[var(--danger)]", text: "text-danger" },
  unknown: { label: "No sync data", dot: "bg-muted-foreground", text: "text-muted-foreground" },
};

export function SyncHealthIndicator({ status, className }: { status: SyncHealth["status"]; className?: string }) {
  const config = healthConfig[status];
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <span className={cn("w-2 h-2 rounded-full", config.dot, status === "healthy" && "motion-safe:animate-pulse")} />
      <span className={cn("text-xs font-medium", config.text)}>{config.label}</span>
    </div>
  );
}

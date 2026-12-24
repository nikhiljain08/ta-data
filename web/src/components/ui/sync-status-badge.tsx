import { cn } from "@/lib/utils";
import type { SyncRun } from "@/lib/domain-types";

const runStatusConfig: Record<SyncRun["status"], { label: string; className: string }> = {
  running: { label: "Running", className: "bg-iris-light text-iris-foreground" },
  completed: { label: "Completed", className: "bg-success text-success" },
  failed: { label: "Failed", className: "bg-danger text-danger" },
  partial: { label: "Partial", className: "bg-warning text-warning" },
};

export function SyncRunStatusBadge({ status, className }: { status: SyncRun["status"]; className?: string }) {
  const config = runStatusConfig[status] ?? runStatusConfig.completed;
  return (
    <span className={cn("inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold", config.className, className)}>
      {status === "running" && <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />}
      {config.label}
    </span>
  );
}

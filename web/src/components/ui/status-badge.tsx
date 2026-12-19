import { cn } from "@/lib/utils";

type Status = "critical" | "overdue" | "current" | "due" | "upcoming" | "ok" | "low" | "adequate" | "good" | "live" | "delayed" | "error";

const statusConfig: Record<Status, { label: string; className: string }> = {
  critical: { label: "Critical", className: "bg-danger text-danger-foreground" },
  overdue: { label: "Overdue", className: "bg-warning text-warning-foreground" },
  current: { label: "Current", className: "bg-success text-success-foreground" },
  due: { label: "Due today", className: "bg-warning text-warning-foreground" },
  upcoming: { label: "Upcoming", className: "bg-muted text-muted-foreground" },
  ok: { label: "On time", className: "bg-success text-success-foreground" },
  low: { label: "Low stock", className: "bg-danger text-danger-foreground" },
  adequate: { label: "Adequate", className: "bg-warning text-warning-foreground" },
  good: { label: "Good", className: "bg-success text-success-foreground" },
  live: { label: "Live", className: "bg-success text-success-foreground" },
  delayed: { label: "Delayed", className: "bg-warning text-warning-foreground" },
  error: { label: "Error", className: "bg-danger text-danger-foreground" },
};

interface StatusBadgeProps {
  status: Status;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const config = statusConfig[status];
  return (
    <span className={cn(
      "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold",
      config.className,
      className
    )}>
      {config.label}
    </span>
  );
}

const voucherTypeConfig: Record<string, { label: string; className: string }> = {
  sales: { label: "Sales invoice", className: "bg-primary/10 text-primary" },
  purchase: { label: "Purchase bill", className: "bg-danger/10 text-danger" },
  receipt: { label: "Receipt", className: "bg-success/10 text-success" },
  payment: { label: "Payment", className: "bg-warning/10 text-warning" },
  journal: { label: "Journal", className: "bg-muted text-muted-foreground" },
  "debit-note": { label: "Debit note", className: "bg-warning/10 text-warning" },
  "credit-note": { label: "Credit note", className: "bg-success/10 text-success" },
};

export function VoucherTypeBadge({ type }: { type: string }) {
  const config = voucherTypeConfig[type] ?? voucherTypeConfig.journal;
  return (
    <span className={cn(
      "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-semibold whitespace-nowrap",
      config.className
    )}>
      {config.label}
    </span>
  );
}

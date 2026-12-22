import { cn } from "@/lib/utils";
import { PO_STATUS_LABEL, type PoStatus } from "@/lib/local/po-adapt";

const STATUS_CLASS: Record<PoStatus, string> = {
  cancelled: "bg-danger text-danger-foreground",
  optional: "bg-muted text-muted-foreground",
  billed: "bg-success text-success-foreground",
  "part-billed": "bg-warning text-warning-foreground",
  "not-billed": "bg-muted text-muted-foreground",
};

export function PoStatusChip({ status }: { status: PoStatus }) {
  return <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-semibold", STATUS_CLASS[status])}>{PO_STATUS_LABEL[status]}</span>;
}

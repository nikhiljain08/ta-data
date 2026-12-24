import { cn } from "@/lib/utils";
import { PO_STATUS_LABEL, type PoStatus } from "@/lib/local/po-adapt";

const STATUS_CLASS: Record<PoStatus, string> = {
  cancelled: "bg-danger text-danger",
  optional: "bg-muted text-foreground",
  billed: "bg-success text-success",
  "part-billed": "bg-warning text-warning",
  "not-billed": "bg-muted text-foreground",
};

export function PoStatusChip({ status }: { status: PoStatus }) {
  return <span className={cn("inline-flex items-center rounded-full px-2.5 py-1 text-xs font-bold", STATUS_CLASS[status])}>{PO_STATUS_LABEL[status]}</span>;
}

import { Lock } from "lucide-react";
import { cn } from "@/lib/utils";

export function ReadOnlyBadge({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 text-[11px] text-muted-foreground", className)}>
      <Lock aria-hidden className="h-3 w-3" />
      Read-only copy of Tally
    </span>
  );
}

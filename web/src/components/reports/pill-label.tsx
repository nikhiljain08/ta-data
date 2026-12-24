import type { ComponentProps, ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export const PILL_CONTROL = "h-full min-w-0 cursor-pointer bg-transparent text-sm font-bold text-foreground outline-none";

/** One white pill that holds a control and its name; the ring goes round the whole pill. */
export function PillLabel({ text, icon, children }: { text: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <label className="inline-flex h-11 min-w-0 max-w-full cursor-pointer items-center gap-2 rounded-full bg-surface px-4 text-sm text-muted-foreground transition-shadow has-focus-visible:ring-3 has-focus-visible:ring-ring/50">
      {icon && <span aria-hidden className="shrink-0 [&_svg]:size-4">{icon}</span>}
      <span className="shrink-0">{text}</span>
      {children}
    </label>
  );
}

export function PillSelect({ className, ...props }: ComponentProps<"select">) {
  return (
    <span className="relative flex h-full min-w-0 items-center">
      <select className={cn(PILL_CONTROL, "max-w-full appearance-none truncate pr-6 [field-sizing:content] [&>option]:bg-popover [&>option]:text-popover-foreground", className)} {...props} />
      <ChevronDown aria-hidden className="pointer-events-none absolute right-0 size-4" />
    </span>
  );
}

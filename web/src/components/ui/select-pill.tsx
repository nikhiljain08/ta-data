import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

export function SelectPill({ className, ...props }: ComponentProps<"select">) {
  return <select className={cn("h-10 min-w-0 cursor-pointer rounded-full border border-input bg-surface px-4 text-sm font-semibold text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50", className)} {...props} />;
}

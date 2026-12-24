import type { ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

/** A labelled text box. */
export function Field({ label, wrapClassName, ...props }: { label: string; wrapClassName?: string } & ComponentProps<"input">) {
  return (
    <label className={cn("grid min-w-0 gap-1.5 text-xs font-medium text-muted-foreground", wrapClassName)}>
      {label}
      <Input {...props} />
    </label>
  );
}

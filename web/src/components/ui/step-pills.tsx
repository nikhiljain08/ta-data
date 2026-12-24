import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

/** Where you are in a set of steps: done, current (iris), still to come. `vertical` turns to a column on wide screens. */
export function StepPills({ steps, at, label, vertical = false, className }: { steps: readonly string[]; at: number; label: string; vertical?: boolean; className?: string }) {
  return (
    <ol aria-label={label} className={cn("flex flex-wrap gap-2", vertical && "lg:flex-col", className)}>
      {steps.map((s, i) => (
        <li key={s} aria-current={i === at ? "step" : undefined} className={cn("flex min-h-9 items-center gap-2 rounded-full py-1 pl-1.5 pr-4 text-[13px] font-bold transition-colors", i === at ? "bg-iris text-white" : i < at ? "bg-iris-light text-iris-foreground" : vertical ? "bg-surface text-muted-foreground" : "bg-card text-muted-foreground")}>
          <span aria-hidden className={cn("flex size-6 shrink-0 items-center justify-center rounded-full text-xs", i === at ? "bg-white text-iris" : i < at ? "bg-iris text-white" : "bg-muted text-foreground")}>
            {i < at ? <Check className="size-3.5" /> : i + 1}
          </span>
          {s}
        </li>
      ))}
    </ol>
  );
}

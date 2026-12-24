import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** A labelled bar filled to `share` (0 to 1). The exact figures stand over it as text. */
export function ShareBar({ label, value, share, tone = "iris" }: { label: ReactNode; value: ReactNode; share: number; tone?: "iris" | "amber" }) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span className="min-w-0 truncate text-muted-foreground">{label}</span>
        <span className="shrink-0 font-bold">{value}</span>
      </div>
      <div aria-hidden className="mt-2 h-2.5 overflow-hidden rounded-full bg-muted print:[print-color-adjust:exact]">
        <div className={cn("grow-right h-full rounded-full", tone === "iris" ? "bg-iris" : "bg-[var(--amber)]")} style={{ width: `${Math.min(Math.max(share, 0), 1) * 100}%` }} />
      </div>
    </div>
  );
}

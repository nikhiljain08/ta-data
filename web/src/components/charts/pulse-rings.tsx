import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

const RINGS = ["inset-0 opacity-25", "inset-5 opacity-45", "inset-10 opacity-80"];

/** Rings that beat around one figure. `live` false holds them still: nothing is coming in from Tally. */
export function PulseRings({ children, live = true, className }: { children: ReactNode; live?: boolean; className?: string }) {
  return (
    <div className={cn("relative size-[196px] shrink-0", className)}>
      {RINGS.map((r, i) => <span key={r} aria-hidden className={cn("absolute rounded-full border border-[var(--chart-1)]", r, live && "beat")} style={{ "--i": 2 - i } as CSSProperties} />)}
      <span aria-hidden className={cn("absolute inset-0", live && "orbit")}>
        <span className={cn("absolute -top-[5px] left-1/2 size-2.5 -translate-x-1/2 rounded-full", live ? "bg-iris" : "bg-[var(--amber)]")} />
      </span>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-iris-foreground">{children}</div>
    </div>
  );
}

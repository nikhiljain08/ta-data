import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Dots on stems for a few periods; the highest is iris. `label` carries the exact figure. */
export function Lollipop({ points, label }: { points: { key: string; tick: string; value: number; label: string }[]; label: string }) {
  const top = Math.max(...points.map((p) => p.value), 0);
  return (
    <ul aria-label={label} className="flex h-full min-h-[104px] items-end justify-between">
      {points.map((p, i) => (
        <li key={p.key} title={p.label} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5 text-xs font-semibold">
          <span className="flex w-full flex-1 items-end justify-center pt-2">
            <span aria-hidden className="grow-up relative w-1 rounded-full bg-track" style={{ "--i": i * 3, height: `${top > 0 ? Math.max((p.value / top) * 100, 8) : 8}%` } as CSSProperties}>
              <span className={cn("absolute -left-1 -top-1.5 size-3 rounded-full", p.value === top && top > 0 ? "bg-iris" : "bg-[var(--amber)]")} />
            </span>
          </span>
          <span aria-hidden>{p.tick}</span>
          <span className="sr-only">{p.label}</span>
        </li>
      ))}
    </ul>
  );
}

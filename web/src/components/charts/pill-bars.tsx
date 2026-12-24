"use client";

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export interface PillBar {
  key: string;
  /** Plotting only; a negative or missing value draws the shortest bar. */
  value: number;
  /** Under the bar; empty = no tick. */
  tick: string;
  /** What a screen reader hears, with the exact figure. */
  label: string;
  /** Over the picked bar. */
  tip: string;
}

/** Rounded bars you can press. Iris = picked, amber = the one it is compared with. */
export function PillBars({ bars, picked, compared, onPick, label, height = 170, axis }: { bars: PillBar[]; picked: string | null; compared?: string | null; onPick: (key: string) => void; label: string; height?: number; axis?: (v: number) => string }) {
  const max = Math.max(...bars.map((b) => b.value), 0) || 1;
  const steps = axis ? [1, 2 / 3, 1 / 3, 0] : [];
  // The figure over the picked bar needs its own room at the top.
  const plot = height - 24;
  return (
    <div className="flex gap-3">
      {axis && (
        <div aria-hidden className="relative w-12 shrink-0 text-right text-xs text-muted-foreground max-sm:hidden" style={{ height }}>
          {steps.map((s) => <span key={s} className="num absolute right-0 translate-y-1/2" style={{ bottom: s * plot }}>{axis(max * s)}</span>)}
        </div>
      )}
      <div className="min-w-0 flex-1">
        <div role="group" aria-label={label} className="relative flex items-end gap-1 sm:gap-1.5" style={{ height }}>
          {steps.map((s) => <span key={s} aria-hidden className="absolute inset-x-0 border-t border-dashed border-border" style={{ bottom: s * plot }} />)}
          {bars.map((b, i) => {
            const on = b.key === picked;
            // The end figures lean inwards, or they would leave the panel.
            const edge = i < 2 ? "left-0" : i > bars.length - 3 ? "right-0" : "left-1/2 -translate-x-1/2";
            return (
              <button key={b.key} type="button" aria-label={b.label} aria-pressed={on} title={b.label} onClick={() => onPick(b.key)} className="group relative flex h-full min-w-0 flex-1 cursor-pointer items-end justify-center rounded-full">
                {on && <span className={cn("num absolute whitespace-nowrap text-xs font-extrabold text-foreground", edge)} style={{ bottom: plot + 4 }}>{b.tip}</span>}
                <span
                  className={cn("grow-up block w-full max-w-[18px] rounded-full transition-[height,background-color,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]", on ? "bg-iris" : b.key === compared ? "bg-[var(--amber)]" : "bg-bar group-hover:opacity-70")}
                  style={{ "--i": i, height: Math.max((b.value / max) * plot, 6) } as CSSProperties}
                />
              </button>
            );
          })}
        </div>
        <div aria-hidden className="mt-2 flex gap-1 sm:gap-1.5">
          {bars.map((b) => <span key={b.key} className="flex min-w-0 flex-1 justify-center whitespace-nowrap text-xs text-muted-foreground">{b.tick}</span>)}
        </div>
      </div>
    </div>
  );
}

/** Small bars with no scale, for a tile. The figures stand next to it as text. */
export function MiniBars({ values, className }: { values: number[]; className?: string }) {
  const max = Math.max(...values, 0) || 1;
  return (
    <span aria-hidden className={cn("flex items-end justify-center gap-1.5 rounded-2xl bg-[#12162b] p-3 dark:bg-surface", className)}>
      {values.map((v, i) => <span key={i} className={cn("grow-up w-1.5 max-w-3 flex-1 rounded-full", i === 0 ? "bg-[var(--amber)]" : "bg-[#8d88f0]")} style={{ "--i": i * 3, height: `${Math.max((v / max) * 100, 12)}%` } as CSSProperties} />)}
    </span>
  );
}

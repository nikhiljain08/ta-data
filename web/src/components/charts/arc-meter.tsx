import { cn } from "@/lib/utils";

/** A half ring filled to `pct`; over 100 is full, below 0 or null is empty. The exact figure stands next to it as text. */
export function ArcMeter({ pct, onIris = false, className }: { pct: number | null; onIris?: boolean; className?: string }) {
  const fill = Math.min(Math.max(pct ?? 0, 0), 100);
  const d = "M8 44 A36 36 0 0 1 80 44";
  return (
    <svg aria-hidden viewBox="0 0 88 52" fill="none" strokeWidth={10} strokeLinecap="round" className={cn("h-14 w-24", className)}>
      <path d={d} className={onIris ? "stroke-white/25" : "stroke-track"} />
      {fill > 0 && <path d={d} pathLength={100} strokeDasharray="100 200" style={{ strokeDashoffset: 100 - fill }} className={cn("transition-[stroke-dashoffset] duration-700", onIris ? "stroke-white" : "stroke-iris")} />}
    </svg>
  );
}

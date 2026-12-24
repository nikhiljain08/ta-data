"use client";

import { useEffect, useState } from "react";
import { formatCompact } from "@/lib/format/money";
import { cn } from "@/lib/utils";

const MS = 700;

/** 0 to 1 once after each change of `key`; 1 on the server and with reduced motion. */
function useProgress(key: string): number {
  const [p, setP] = useState(1);
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches !== false) return;
    let frame = 0;
    const start = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - start) / MS));
      setP(1 - (1 - t) ** 4);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // A figure must never be left half way.
    return () => { cancelAnimationFrame(frame); setP(1); };
  }, [key]);
  return p;
}

/** Compact money that counts up to its value. The last frame is the exact string, never the plotted number. */
export function CountUpMoney({ value, currency, className }: { value: string; currency: string; className?: string }) {
  const p = useProgress(`${currency}${value}`);
  const n = Number(value);
  return <span className={cn("num", className)}>{formatCompact(p === 1 || !Number.isFinite(n) ? value : (n * p).toFixed(0), currency)}</span>;
}

export function CountUpNumber({ value, className }: { value: number; className?: string }) {
  const p = useProgress(String(value));
  return <span className={cn("num", className)}>{Math.round(value * p).toLocaleString("en-IN")}</span>;
}

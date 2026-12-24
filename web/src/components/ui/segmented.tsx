"use client";

import { useId } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

/** A row of choices with one picked; the iris pill slides to it. */
export function Segmented<K extends string>({ options, value, onChange, label, className }: { options: readonly { key: K; label: string }[]; value: K; onChange: (k: K) => void; label: string; className?: string }) {
  const id = useId();
  const reduced = useReducedMotion() === true;
  return (
    <div role="group" aria-label={label} className={cn("flex flex-wrap items-center gap-1", className)}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={() => onChange(o.key)} className={cn("relative h-9 cursor-pointer rounded-full px-4 text-[13px] font-bold transition-colors", on ? "text-white" : "text-muted-foreground hover:text-foreground")}>
            {on && <motion.span layoutId={id} aria-hidden className="absolute inset-0 rounded-full bg-iris" transition={reduced ? { duration: 0 } : { type: "spring", stiffness: 420, damping: 36 }} />}
            <span className="relative">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

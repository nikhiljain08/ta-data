import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

const TONES = {
  plain: "bg-surface text-foreground",
  quiet: "bg-muted text-foreground",
  iris: "bg-iris-light text-iris-foreground",
  amber: "bg-amber-light text-amber-foreground",
  success: "bg-success text-success",
  warning: "bg-warning text-warning",
  danger: "bg-danger text-danger",
  /** On the iris tile, in both themes. */
  white: "bg-white text-[#3a33b8]",
} as const;
export type PillTone = keyof typeof TONES;

/** A small rounded label: a type, a state, a change. */
export function Pill({ children, tone = "plain", className }: { children: ReactNode; tone?: PillTone; className?: string }) {
  return <span className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-bold", TONES[tone], className)}>{children}</span>;
}

/** A round icon link; the label is what a screen reader hears and the hover title. */
export function RoundLink({ href, label, children, className }: { href: string; label: string; children: ReactNode; className?: string }) {
  return (
    <Link href={href} aria-label={label} title={label} className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-foreground transition-colors hover:bg-ink hover:text-ink-foreground [&_svg]:size-4", className)}>
      {children}
    </Link>
  );
}

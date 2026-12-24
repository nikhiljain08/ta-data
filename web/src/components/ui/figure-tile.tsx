import type { ReactNode } from "react";
import { Panel } from "@/components/ui/panel";
import { cn } from "@/lib/utils";

interface FigureTileProps {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  /** Sits over the figure: a type or a state. */
  pill?: ReactNode;
  /** "iris" for the one figure the page is about. */
  tone?: "plain" | "iris";
  order?: number;
  className?: string;
}

/** One exact figure in its own panel. The size follows the tile's width, so a long rupee amount stays on one line. */
export function FigureTile({ label, value, note, pill, tone = "plain", order, className }: FigureTileProps) {
  const iris = tone === "iris";
  return (
    // Browsers leave out backgrounds on paper, so white text has to turn dark there.
    <Panel tone={tone} order={order} className={cn("@container flex flex-col justify-between gap-5", iris && "print:text-foreground print:shadow-none", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-bold">{label}</p>
        {pill}
      </div>
      <div>
        <p className={cn("break-words font-extrabold leading-none tracking-tight", iris ? "text-[clamp(1.25rem,10.5cqw,2.5rem)]" : "text-[clamp(1.125rem,9.5cqw,1.75rem)]")}>{value}</p>
        {note && <p className={cn("mt-2 text-sm", iris ? "text-white" : "text-muted-foreground")}>{note}</p>}
      </div>
    </Panel>
  );
}

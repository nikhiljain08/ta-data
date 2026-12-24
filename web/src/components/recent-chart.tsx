"use client";

import { useState, type ReactNode } from "react";
import { ArrowUpRight } from "lucide-react";
import { PillBars } from "@/components/charts/pill-bars";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { RoundLink } from "@/components/ui/pill";
import { formatTallyDate } from "@/lib/format/date";
import { cn } from "@/lib/utils";

export interface RecentPoint {
  key: string;
  /** Tally date text. */
  date: string;
  /** Plotting only. */
  value: number;
  /** The exact figure, and its short form for over the bar. */
  figure: string;
  tip: string;
  name: string;
  pill: ReactNode;
  href: string;
}

const MAX_BARS = 18;

/** A date under a bar only where the day changes, and never so close that two would touch. */
function ticks(points: RecentPoint[]): string[] {
  let last = -99;
  return points.map((p, i) => {
    if (i - last < 4 || (i > 0 && points[i - 1]!.date === p.date)) return "";
    last = i;
    return formatTallyDate(p.date).slice(0, 6);
  });
}

/** The latest vouchers as bars, oldest first; press one to read it. `points` come newest first, as the tables list them. */
export function RecentChart({ title, unit, points, order, className }: { title: string; unit: string; points: RecentPoint[]; order?: number; className?: string }) {
  const shown = points.slice(0, MAX_BARS).reverse();
  const [key, setKey] = useState<string | null>(null);
  const picked = shown.find((p) => p.key === key) ?? shown.at(-1);
  if (!picked) return null;
  const under = ticks(shown);
  return (
    <Panel order={order} className={cn("flex flex-col print:hidden", className)}>
      <PanelHeader title={title} note="Press a bar to read it" action={<RoundLink href={picked.href} label={`Open ${picked.name}`} className="print:hidden"><ArrowUpRight aria-hidden /></RoundLink>} />
      <div aria-live="polite" className="mt-3 flex flex-wrap items-end gap-x-8 gap-y-2">
        <div>
          <p className="num text-2xl font-extrabold leading-none tracking-tight">{picked.figure}</p>
          <p className="mt-1.5 text-xs text-muted-foreground">{unit}</p>
        </div>
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2 text-sm font-bold">{picked.name}{picked.pill}</p>
          <p className="mt-1.5 text-xs text-muted-foreground">{formatTallyDate(picked.date)}</p>
        </div>
      </div>
      <div className="mt-auto pt-3">
        <PillBars
          label={title}
          height={190}
          picked={picked.key}
          onPick={setKey}
          bars={shown.map((p, i) => ({ key: p.key, value: p.value, tick: under[i]!, tip: p.tip, label: `${p.name}, ${formatTallyDate(p.date)}, ${p.figure}` }))}
        />
      </div>
    </Panel>
  );
}

"use client";

import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import { PillBars } from "@/components/charts/pill-bars";
import { Button } from "@/components/ui/button";
import { CountUpMoney } from "@/components/ui/count-up";
import { Money } from "@/components/ui/money";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill } from "@/components/ui/pill";
import { Segmented } from "@/components/ui/segmented";
import { StateBlock } from "@/components/ui/state-block";
import { MEASURES, change, monthLabel, monthName, yearBefore, type Measure } from "@/lib/dashboard";
import { formatAxis, formatCompact } from "@/lib/format/money";
import type { AnalyticsMonth } from "@/lib/reports/types";

function ChangePill({ pct }: { pct: number }) {
  const Icon = pct < 0 ? ArrowDownRight : ArrowUpRight;
  return (
    <Pill tone="iris">
      <Icon aria-hidden className="size-3.5" />
      <span className="sr-only">{pct < 0 ? "Down" : "Up"}</span>
      {Math.abs(pct).toFixed(1)}%
    </Pill>
  );
}

/** Every month of this year and the last; press one to see it against the same month a year before. `months` undefined = not read yet. */
export function TrendPanel({ months, failed, currency, order, className }: { months: AnalyticsMonth[] | undefined; failed: boolean; currency: string; order?: number; className?: string }) {
  const [measure, setMeasure] = useState<Measure>("sales");
  const [chosen, setChosen] = useState<string | null>(null);
  const list = months ?? [];
  // The last whole month: the running one always looks like a fall.
  const found = list.findIndex((m) => m.month === chosen);
  const at = found >= 0 ? found : Math.max(list.length - 2, 0);
  const now = list[at];
  const before = now && list.find((m) => m.month === yearBefore(now.month));
  const name = MEASURES.find((m) => m.key === measure)!.label;
  const pct = now ? change(now[measure], before?.[measure]) : null;
  const every = Math.max(1, Math.ceil(list.length / 7));

  return (
    <Panel order={order} className={className}>
      <PanelHeader title="Month by month" action={now && (
          <div className="flex items-center gap-1.5">
            <p className="mr-2 text-[13px] text-muted-foreground max-sm:hidden">Press a bar to see that month</p>
            <Button size="icon" variant="outline" className="border-transparent" aria-label="Month before" disabled={at === 0} onClick={() => setChosen(list[at - 1]!.month)}><ChevronLeft aria-hidden /></Button>
            <Button size="icon" variant="outline" className="border-transparent" aria-label="Month after" disabled={at === list.length - 1} onClick={() => setChosen(list[at + 1]!.month)}><ChevronRight aria-hidden /></Button>
          </div>
        )} />
      {!now ? (
        <StateBlock className="py-16" kind={months ? "empty" : failed ? "error" : "loading"} {...(months ? { title: "No vouchers yet", hint: "Months appear after the first sync brings in vouchers." } : failed ? { title: "The months could not be read" } : {})} />
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-start gap-x-6 gap-y-3 sm:gap-x-8">
            <div>
              <p className="figure flex items-center gap-2 whitespace-nowrap text-xl font-extrabold tracking-tight sm:text-2xl"><CountUpMoney value={now[measure]} currency={currency} />{pct !== null && <ChangePill pct={pct} />}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{name} in {monthLabel(now.month)}</p>
            </div>
            <div className="flex-1">
              <p className="figure whitespace-nowrap text-xl sm:text-2xl font-extrabold tracking-tight">{before ? <Money value={before[measure]} mode="compact" currency={currency} /> : <span className="text-muted-foreground">None</span>}</p>
              <p className="mt-0.5 text-[13px] text-muted-foreground">{monthLabel(yearBefore(now.month))}</p>
            </div>
          </div>
          <div className="mt-3">
            <PillBars
              label={`${name} by month`}
              axis={(v) => formatAxis(v, currency)}
              picked={now.month}
              compared={yearBefore(now.month)}
              onPick={setChosen}
              bars={list.map((m, i) => {
                const text = formatCompact(m[measure], currency);
                return { key: m.month, value: Number(m[measure]), tick: i % every === 0 ? monthName(m.month) : "", label: `${monthLabel(m.month)}, ${name} ${text}`, tip: text };
              })}
            />
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <Segmented label="What to show" options={MEASURES} value={measure} onChange={setMeasure} className="-ml-1" />
            <p className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full bg-iris" />Picked</span>
              {before && <span className="flex items-center gap-1.5"><span aria-hidden className="size-2.5 rounded-full bg-[var(--amber)]" />A year before</span>}
            </p>
          </div>
        </>
      )}
    </Panel>
  );
}

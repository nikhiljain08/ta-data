import { progressLabel, progressPercent, type Progress } from "@/lib/agent-text";

type Entry = [guid: string, p: Progress];

export const stillReading = (progress: Record<string, Progress>): Entry[] => Object.entries(progress).filter(([, p]) => p.total > 0 && p.done < p.total);

/** One figure for all companies together, finished ones included, so it does not jump back when one finishes. */
export function overallPercent(progress: Record<string, Progress>): number {
  const all = Object.values(progress).filter((p) => p.total > 0);
  return progressPercent({ done: all.reduce((n, p) => n + p.done, 0), total: all.reduce((n, p) => n + p.total, 0) });
}

/** A bar for each company that is being read. */
export function ReadProgress({ running, companies }: { running: Entry[]; companies: { guid: string; name: string }[] }) {
  return (
    <div className="space-y-2" aria-live="polite">
      {running.map(([g, p]) => (
        <div key={g} className="space-y-2 rounded-2xl bg-surface px-4 py-3">
          <div className="flex flex-wrap justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <span className="font-bold text-foreground">{companies.find((c) => c.guid === g)?.name ?? "Company"}</span>
            <span className="num">{progressLabel(p)}</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label="Reading" aria-valuenow={progressPercent(p)} aria-valuemin={0} aria-valuemax={100}>
            <div className="h-full rounded-full bg-iris transition-[width] duration-500" style={{ width: `${progressPercent(p)}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

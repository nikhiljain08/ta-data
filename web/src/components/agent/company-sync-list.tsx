import { entityLabel, failureText, skippedText } from "@/lib/agent-text";
import type { SyncHealth } from "@/lib/domain-types";
import { formatAgo } from "@/lib/format/date";
import { cn } from "@/lib/utils";

const STATUS = {
  ok: { label: "Up to date", dot: "bg-[var(--success)]" },
  stale: { label: "May be out of date", dot: "bg-[var(--warning)]" },
  failing: { label: "Last sync failed", dot: "bg-[var(--danger)]" },
  never: { label: "Not synced yet", dot: "bg-muted-foreground" },
} as const;

/** Each company in one line: how it is, when it was last read, and what is wrong in plain words. */
export function CompanySyncList({ companies }: { companies: SyncHealth["companies"] }) {
  return (
    <section aria-label="Sync state by company" className="overflow-hidden rounded-xl border border-border bg-card">
      <h2 className="border-b border-border px-4 py-3 text-sm font-semibold text-foreground">Companies</h2>
      <ul className="divide-y divide-border">
        {companies.map((c) => {
          const s = STATUS[c.status];
          return (
            <li key={c.name} className="px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm">
                <span className="font-medium text-foreground">{c.name}</span>
                <span className="flex items-center gap-4 text-muted-foreground">
                  <span className="inline-flex items-center gap-2 text-foreground"><span aria-hidden className={cn("h-2 w-2 rounded-full", s.dot)} />{s.label}</span>
                  <span className="w-28 text-right">{c.lastSyncAt === null ? "Never" : formatAgo(c.lastSyncAt)}</span>
                </span>
              </div>
              {c.status === "failing" && c.lastError && <p className="mt-1 text-xs text-muted-foreground">{failureText(c.lastError.message).text}, while reading {entityLabel(c.lastError.entity)}.</p>}
              {c.skipped > 0 && <p className="mt-1 text-xs text-warning">{skippedText(c.skipped)}. Open them in Tally, check them and save them again.</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill, type PillTone } from "@/components/ui/pill";
import { entityLabel, failureText, skippedText } from "@/lib/agent-text";
import type { SyncHealth } from "@/lib/domain-types";
import { formatAgo } from "@/lib/format/date";

const STATUS: Record<SyncHealth["companies"][number]["status"], { label: string; tone: PillTone }> = {
  ok: { label: "Up to date", tone: "success" },
  stale: { label: "May be out of date", tone: "warning" },
  failing: { label: "Last sync failed", tone: "danger" },
  never: { label: "Not synced yet", tone: "quiet" },
};

/** Each company in one row: how it is, when it was last read, and what is wrong in plain words. */
export function CompanySyncList({ companies, order }: { companies: SyncHealth["companies"]; order?: number }) {
  return (
    <Panel label="Sync state by company" order={order}>
      <PanelHeader title="Companies" note="When each one was last read from Tally" />
      <ul className="mt-4 space-y-2">
        {companies.map((c) => {
          const s = STATUS[c.status];
          return (
            <li key={c.name} className="rounded-2xl bg-surface px-4 py-3">
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
                <span className="font-bold text-foreground">{c.name}</span>
                <span className="flex items-center gap-3">
                  <span className="num text-xs text-muted-foreground">{c.lastSyncAt === null ? "Never" : formatAgo(c.lastSyncAt)}</span>
                  <Pill tone={s.tone}>{s.label}</Pill>
                </span>
              </div>
              {c.status === "failing" && c.lastError && <p className="mt-1.5 text-xs text-muted-foreground">{failureText(c.lastError.message).text}, while reading {entityLabel(c.lastError.entity)}.</p>}
              {c.skipped > 0 && <p className="mt-1.5 text-xs text-warning">{skippedText(c.skipped)}. Open them in Tally, check them and save them again.</p>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

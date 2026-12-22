"use client";

import { useEffect, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  agentCall, useAgentState, useAct, ActivityLog, Chip, Companies, TallyOff, btn, card, primary,
  type AgentSnapshot,
} from "@/components/agent-panel";
import { activityAdvice, agentHeadline, progressLabel, progressPercent } from "@/lib/agent-text";
import { StateBlock } from "@/components/ui/state-block";

export function AgentCardView({ s, onAct, msg }: { s: AgentSnapshot; onAct: (name: "pause" | "resume" | "sync-now") => void; msg?: string }) {
  const h = agentHeadline(s.state);
  const paused = s.state === "paused";
  const syncing = s.state === "syncing";
  const running = Object.entries(s.progress).filter(([, p]) => p.total > 0 && p.done < p.total);
  return (
    <section className={card} aria-label="Agent">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">TallySync agent</h2>
            <Chip tone={h.tone}>{h.title}</Chip>
          </div>
          <p className="max-w-xl text-xs text-muted-foreground">{h.detail}</p>
        </div>
        <div className="flex gap-2">
          <button className={btn} onClick={() => onAct(paused ? "resume" : "pause")}>{paused ? "Resume" : "Pause"}</button>
          <button
            className={primary}
            disabled={syncing}
            title={syncing ? "A sync is already running. The next one starts when it finishes." : s.state === "tally-busy" ? "Tally was slow, so the agent is resting. It starts again by itself; this asks it to try now." : "Check Tally for changes now"}
            onClick={() => onAct("sync-now")}
          >
            {syncing ? "Syncing…" : "Sync now"}
          </button>
        </div>
      </div>
      {running.length > 0 && (
        <div className="space-y-3" aria-live="polite">
          {running.map(([g, p]) => (
            <div key={g} className="space-y-1">
              <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
                <span className="font-medium text-foreground">{s.companies.find((c) => c.guid === g)?.name ?? "Company"}</span>
                <span>{progressLabel(p)}</span>
              </div>
              <div className="h-1.5 rounded bg-muted" role="progressbar" aria-valuenow={progressPercent(p)} aria-valuemin={0} aria-valuemax={100}>
                <div className="h-1.5 rounded bg-primary" style={{ width: `${progressPercent(p)}%` }} />
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Tally can be slow with big companies. This is normal.</p>
        </div>
      )}
      {msg && <p role="alert" className="text-xs text-red-600">{msg}</p>}
    </section>
  );
}

export function TallyHelpView({ onRetry }: { onRetry: () => void }) {
  return <TallyOff onRetry={onRetry} />;
}

type Activity = { at: string; id: string; detail: string; ms: number; bytesIn: number; outcome: string };

export function ErrorsView({ rows }: { rows: Activity[] | null }) {
  if (rows === null) return null;
  const bad = rows.filter((r) => r.outcome !== "ok");
  const seen = new Set<string>();
  const kinds = bad.filter((r) => (seen.has(r.outcome) ? false : (seen.add(r.outcome), true)));
  return (
    <section className={card} aria-label="Problems">
      <h3 className="text-sm font-semibold text-foreground">Problems</h3>
      {kinds.length === 0 ? (
        <p className="text-sm text-muted-foreground">No problems in the recent requests to Tally.</p>
      ) : (
        <ul className="space-y-2">
          {kinds.map((r) => {
            const a = activityAdvice(r.outcome);
            if (!a) return null;
            const n = bad.filter((b) => b.outcome === r.outcome).length;
            return (
              <li key={r.outcome} className={cn("flex gap-2 rounded-md border border-border p-3 text-sm")}>
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                <div>
                  <p className="font-medium text-foreground">{a.what}{n > 1 ? ` (${n} times)` : ""}</p>
                  <p className="text-xs text-muted-foreground">{a.advice}</p>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function useRecentActivity(): Activity[] | null {
  const [rows, setRows] = useState<Activity[] | null>(null);
  useEffect(() => {
    let live = true;
    const run = () => void agentCall<Activity[]>("activity", undefined, true).then((r) => { if (live && r.ok) setRows(r.data); });
    run();
    const t = setInterval(() => document.visibilityState !== "hidden" && run(), 5000);
    return () => { live = false; clearInterval(t); };
  }, []);
  return rows;
}

// Agent half of the Sync Center: card, Tally-off help, company choice, problems, activity log.
export function SyncAgentSection() {
  const { data: s, error } = useAgentState();
  const { act, msg } = useAct();
  const rows = useRecentActivity();
  if (!s) return error ? <StateBlock kind="error" title="TallySync is not answering" hint={error.message} /> : null;
  const chosen = s.state !== "choose-companies";
  return (
    <div className="space-y-4">
      <AgentCardView s={s} msg={msg} onAct={(n) => void act(n)} />
      {s.state === "tally-not-found" && <TallyHelpView onRetry={() => void act("retry")} />}
      {s.state === "choose-companies" && <Companies first all={s.companies} selected={[]} onSave={(g) => void act("choose-companies", { guids: g })} />}
      {chosen && <ErrorsView rows={rows} />}
      {chosen && <ActivityLog />}
      {chosen && s.state !== "tally-not-found" && (
        <Companies key={(s.selected ?? []).join(",") + "|" + s.companies.map((c) => c.guid).join(",")} all={s.companies} selected={s.selected ?? s.companies.map((c) => c.guid)} onSave={(g) => void act("choose-companies", { guids: g })} />
      )}
    </div>
  );
}

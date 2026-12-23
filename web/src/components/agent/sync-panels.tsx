"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  agentCall, useAgentState, useAct, Companies, TallyOff, btn, card, primary,
  type AgentSnapshot,
} from "@/components/agent-panel";
import { activityAdvice, agentHeadline, failureText, progressLabel, progressPercent, type Headline } from "@/lib/agent-text";
import { formatAgo } from "@/lib/format/date";
import type { SyncHealth } from "@/lib/domain-types";
import { CompanySyncList } from "@/components/agent/company-sync-list";
import { StateBlock } from "@/components/ui/state-block";

export function AgentCardView({ s, onAct, msg, failure = null, lastSyncAt }: { s: AgentSnapshot; onAct: (name: "pause" | "resume" | "sync-now") => void; msg?: string; failure?: string | null; lastSyncAt?: string | null }) {
  // Resting is not the same as all well: a failed read is said here, not only further down.
  const h: Headline = s.state === "idle" && failure !== null ? { tone: "warn", title: "Last sync failed", detail: `${failureText(failure).text}. TallySync tries again by itself; your saved data is still shown.` } : agentHeadline(s.state);
  const Icon = { ok: CheckCircle2, warn: AlertTriangle, info: Info }[h.tone];
  const paused = s.state === "paused";
  const syncing = s.state === "syncing";
  const running = Object.entries(s.progress).filter(([, p]) => p.total > 0 && p.done < p.total);
  return (
    <section className={card} aria-label="Agent">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-1 gap-3">
          <Icon aria-hidden className={cn("mt-1 h-5 w-5 shrink-0", { ok: "text-success", warn: "text-warning", info: "text-muted-foreground" }[h.tone])} />
          <div className="space-y-1">
            <h2 className="text-lg font-semibold leading-snug text-foreground">{h.title}</h2>
            <p className="max-w-xl text-sm text-muted-foreground">{h.detail}</p>
            {lastSyncAt !== undefined && <p className="text-sm text-muted-foreground">Last read from Tally: <span className="font-medium text-foreground">{lastSyncAt === null ? "never" : formatAgo(lastSyncAt)}</span></p>}
          </div>
        </div>
        <div className="flex gap-2">
          {s.remote !== true && <button className={btn} onClick={() => onAct(paused ? "resume" : "pause")}>{paused ? "Resume" : "Pause"}</button>}
          <button
            className={primary}
            disabled={syncing || (s.remote === true && paused)}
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
      {msg && <p role="alert" className="text-xs text-danger">{msg}</p>}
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
    <section className={card} aria-label="Recent problems">
      <h3 className="text-sm font-semibold text-foreground">Recent problems</h3>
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
                <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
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

// The top of the Sync Center: how it is going, what to do if Tally is off, and which companies are read.
export function SyncAgentSection({ health }: { health: SyncHealth | undefined }) {
  const { data: s, error } = useAgentState();
  const { act, msg } = useAct();
  const rows = useRecentActivity();
  if (!s) return error ? <StateBlock kind="error" title="TallySync is not answering" hint={error.message} /> : null;
  const chosen = s.state !== "choose-companies";
  return (
    <div className="space-y-4">
      <AgentCardView s={s} msg={msg} failure={health?.companies.find((c) => c.status === "failing")?.lastError?.message ?? null} lastSyncAt={health?.lastSyncAt} onAct={(n) => void act(n)} />
      {s.state === "tally-not-found" && <TallyHelpView onRetry={() => void act("retry")} />}
      {s.state === "choose-companies" && s.remote === true && <StateBlock kind="empty" title="Setup is not finished" hint="Choose the companies on the computer where TallySync runs." />}
      {s.state === "choose-companies" && s.remote !== true && <Companies first all={s.companies} selected={[]} onSave={(g) => void act("choose-companies", { guids: g })} />}
      {chosen && health && health.companies.length > 0 && <CompanySyncList companies={health.companies} />}
      {chosen && rows?.some((r) => r.outcome !== "ok") && <ErrorsView rows={rows} />}
      {chosen && s.remote !== true && s.state !== "tally-not-found" && (
        <Companies key={(s.selected ?? []).join(",") + "|" + s.companies.map((c) => c.guid).join(",")} all={s.companies} selected={s.selected ?? s.companies.map((c) => c.guid)} onSave={(g) => void act("choose-companies", { guids: g })} />
      )}
    </div>
  );
}

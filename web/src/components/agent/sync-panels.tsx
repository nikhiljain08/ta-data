"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Info, Pause, Play, RefreshCw } from "lucide-react";
import { agentCall, useAgentState, useAct, Companies, TallyOff, type AgentSnapshot } from "@/components/agent-panel";
import { CompanySyncList } from "@/components/agent/company-sync-list";
import { overallPercent, ReadProgress, stillReading } from "@/components/agent/read-progress";
import { PulseRings } from "@/components/charts/pulse-rings";
import { Button } from "@/components/ui/button";
import { CountUpNumber } from "@/components/ui/count-up";
import { Notice } from "@/components/ui/notice";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";
import { activityAdvice, agentHeadline, failureText, type Headline } from "@/lib/agent-text";
import type { SyncHealth } from "@/lib/domain-types";
import { formatAgo } from "@/lib/format/date";
import { cn } from "@/lib/utils";

/** The figure in the rings: how far the read is, how many companies are current, or only the state when neither is known. */
function RingFigure({ s, companies, tone }: { s: AgentSnapshot; companies?: SyncHealth["companies"]; tone: Headline["tone"] }) {
  const figure = (big: React.ReactNode, small: string) => (<><span className="text-4xl font-extrabold leading-none tracking-tight">{big}</span><span className="mt-1.5 max-w-24 text-xs font-medium leading-tight">{small}</span></>);
  if (s.state === "syncing" && Object.values(s.progress).some((p) => p.total > 0)) return figure(<span className="num">{overallPercent(s.progress)}%</span>, "read so far");
  if (s.state !== "syncing" && companies && companies.length > 0) return figure(<><CountUpNumber value={companies.filter((c) => c.status === "ok").length} /><span className="text-lg font-bold">/{companies.length}</span></>, companies.length === 1 ? "company is current" : "companies are current");
  const Icon = s.state === "syncing" ? RefreshCw : s.state === "paused" ? Pause : { ok: CheckCircle2, warn: AlertTriangle, info: Info }[tone];
  return <Icon aria-hidden className="size-10" />;
}

export function AgentCardView({ s, onAct, msg, failure = null, lastSyncAt, companies, order }: { s: AgentSnapshot; onAct: (name: "pause" | "resume" | "sync-now") => void; msg?: string; failure?: string | null; lastSyncAt?: string | null; companies?: SyncHealth["companies"]; order?: number }) {
  // Resting is not the same as all well: a failed read is said here, not only further down.
  const h: Headline = s.state === "idle" && failure !== null ? { tone: "warn", title: "Last sync failed", detail: `${failureText(failure).text}. TallySync tries again by itself; your saved data is still shown.` } : agentHeadline(s.state);
  const paused = s.state === "paused";
  const syncing = s.state === "syncing";
  const running = stillReading(s.progress);
  return (
    <Panel label="Agent" order={order} className="overflow-hidden p-6">
      <div className="flex flex-wrap items-center justify-between gap-6">
        <div className="min-w-0 flex-1 basis-64">
          <h2 className="text-2xl font-extrabold leading-tight tracking-tight text-foreground md:text-3xl">{h.title}</h2>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">{h.detail}</p>
          {lastSyncAt !== undefined && <p className="mt-4 text-sm text-muted-foreground">Last read from Tally: <span className="font-bold text-foreground">{lastSyncAt === null ? "never" : formatAgo(lastSyncAt)}</span></p>}
          <div className="mt-6 flex flex-wrap gap-2">
            <Button
              disabled={syncing || (s.remote === true && paused)}
              title={syncing ? "A sync is already running. The next one starts when it finishes." : s.state === "tally-busy" ? "Tally was slow, so the agent is resting. It starts again by itself; this asks it to try now." : "Check Tally for changes now"}
              onClick={() => onAct("sync-now")}
            >{syncing ? "Syncing…" : "Sync now"}</Button>
            {s.remote !== true && <Button variant="outline" onClick={() => onAct(paused ? "resume" : "pause")}>{paused ? <Play aria-hidden /> : <Pause aria-hidden />}{paused ? "Resume" : "Pause"}</Button>}
          </div>
        </div>
        <PulseRings live={syncing || (s.state === "idle" && h.tone === "ok")} className="mx-auto sm:mr-4"><RingFigure s={s} companies={companies} tone={h.tone} /></PulseRings>
      </div>
      {running.length > 0 && (
        <div className="mt-6 space-y-3">
          <ReadProgress running={running} companies={s.companies} />
          <p className="text-xs text-muted-foreground">Tally can be slow with big companies. This is normal.</p>
        </div>
      )}
      {msg && <Notice tone="danger" role="alert" className="mt-4">{msg}</Notice>}
    </Panel>
  );
}

export function TallyHelpView({ onRetry, order }: { onRetry: () => void; order?: number }) {
  return <TallyOff onRetry={onRetry} order={order} />;
}

type Activity = { at: string; id: string; detail: string; ms: number; bytesIn: number; outcome: string };

export function ErrorsView({ rows, order }: { rows: Activity[] | null; order?: number }) {
  if (rows === null) return null;
  const bad = rows.filter((r) => r.outcome !== "ok");
  const seen = new Set<string>();
  const kinds = bad.filter((r) => (seen.has(r.outcome) ? false : (seen.add(r.outcome), true)));
  return (
    <Panel label="Recent problems" order={order}>
      <PanelHeader title="Recent problems" />
      {kinds.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">No problems in the recent requests to Tally.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {kinds.map((r) => {
            const a = activityAdvice(r.outcome);
            if (!a) return null;
            const n = bad.filter((b) => b.outcome === r.outcome).length;
            return (
              <li key={r.outcome}>
                <Notice tone="plain" icon={<AlertTriangle className="text-warning" />} title={<>{a.what}{n > 1 ? ` (${n} times)` : ""}</>}>
                  <p className="mt-0.5 text-xs text-muted-foreground">{a.advice}</p>
                </Notice>
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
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
  const choose = (g: string[]) => void act("choose-companies", { guids: g });
  const problems = chosen && rows?.some((r) => r.outcome !== "ok");
  const tallyOff = s.state === "tally-not-found";
  const picker = chosen && s.remote !== true && !tallyOff;
  return (
    <div className={cn("grid items-start gap-4 [&>*]:min-w-0", (tallyOff || problems || picker) && "xl:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)]")}>
      <div className="space-y-4">
        <AgentCardView order={0} s={s} msg={msg} failure={health?.companies.find((c) => c.status === "failing")?.lastError?.message ?? null} lastSyncAt={health?.lastSyncAt} companies={chosen ? health?.companies : undefined} onAct={(n) => void act(n)} />
        {!chosen && s.remote === true && <StateBlock kind="empty" title="Setup is not finished" hint="Choose the companies on the computer where TallySync runs." />}
        {!chosen && s.remote !== true && <Companies first order={1} all={s.companies} selected={[]} onSave={choose} />}
        {chosen && health && health.companies.length > 0 && <CompanySyncList order={2} companies={health.companies} />}
      </div>
      <div className="space-y-4 empty:hidden">
        {tallyOff && <TallyHelpView order={1} onRetry={() => void act("retry")} />}
        {problems && <ErrorsView order={2} rows={rows} />}
        {picker && <Companies order={3} key={(s.selected ?? []).join(",") + "|" + s.companies.map((c) => c.guid).join(",")} all={s.companies} selected={s.selected ?? s.companies.map((c) => c.guid)} onSave={choose} />}
      </div>
    </div>
  );
}

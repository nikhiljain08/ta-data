import { useCallback, useEffect, useState } from "react";
import type { BackupReply, QueryReply, StatePayload } from "../main/agent-api";
import type { ActivityEntry } from "../main/activity";
import type { AgentState } from "../main/controller";
import { ActivityPanel } from "./ActivityPanel";
import { CompanyPicker } from "./CompanyPicker";
import { PinPanel } from "./PinPanel";
import { ChooseCompanies } from "./ChooseCompanies";
import { Dashboard } from "./dashboard/Dashboard";
import type { QueryBridge } from "./dashboard/bridge";
import { Home } from "./Home";
import { TallyOff } from "./TallyOff";
import type { ViewModel } from "./types";

export type ScreenName = "tally-off" | "choose" | "home";

export function screenFor(state: AgentState): ScreenName {
  if (state === "tally-not-found") return "tally-off";
  if (state === "choose-companies") return "choose";
  return "home";
}

export function toViewModel(p: StatePayload, error?: string): ViewModel {
  const chosen = p.selected === null ? p.companies : p.companies.filter((c) => p.selected?.includes(c.guid));
  const list = p.state === "choose-companies" ? p.companies : chosen;
  return {
    state: p.state,
    error,
    companies: list.map((c) => {
      const pr = p.progress[c.guid];
      const syncing = p.state === "syncing" && pr !== undefined && pr.total > 0 && pr.done < pr.total;
      return {
        guid: c.guid,
        name: c.name,
        status: syncing ? "Syncing" : p.state === "paused" ? "Paused" : "Up to date",
        // The controller does not report these yet; the screen shows a dash rather than a made-up value.
        lastSync: "\u2013",
        records: 0,
        progress: syncing ? Math.round((pr.done / pr.total) * 100) : undefined,
      };
    }),
  };
}

/** Everything the website can ask of the agent: read the state, steer the sync, update, back up. */
export interface AgentBridge extends QueryBridge {
  getState(): Promise<QueryReply<StatePayload>>;
  getActivity(): Promise<QueryReply<ActivityEntry[]>>;
  /** Pause, resume, sync now, retry, choose, update and backup calls. A failure comes back as { ok: false }. */
  act(name: string, body?: unknown): Promise<QueryReply<unknown>>;
}

const POLL_MS = 2000;

export function App({ api, pollMs = POLL_MS }: { api: AgentBridge; pollMs?: number }) {
  const [payload, setPayload] = useState<StatePayload | null>(null);
  const [error, setError] = useState<string>();
  const [installBusy, setInstallBusy] = useState(false);

  const refresh = useCallback(async () => {
    const r = await api.getState();
    if (r.ok) {
      setPayload(r.data);
      setError(undefined);
    } else setError(r.error);
  }, [api]);

  useEffect(() => {
    void refresh();
    if (pollMs <= 0) return;
    const t = setInterval(() => {
      if (document.visibilityState !== "hidden") void refresh();
    }, pollMs);
    return () => clearInterval(t);
  }, [refresh, pollMs]);

  const act = (name: string, body?: unknown): Promise<QueryReply<unknown>> =>
    api.act(name, body).then((r) => {
      void refresh();
      if (!r.ok) setError(r.error);
      return r;
    });
  const backupReply = (name: string) => async (passphrase: string): Promise<BackupReply> => {
    const r = await api.act(name, { passphrase });
    if (!r.ok) return { ok: false, error: r.error };
    return (r.data ?? { ok: false, error: "No answer." }) as BackupReply;
  };

  if (payload === null) {
    return error === undefined ? null : (
      <div className="setup"><main className="main"><h1>TallySync is not reachable</h1><p>{error}</p></main></div>
    );
  }
  const vm = toViewModel(payload, error);
  switch (screenFor(payload.state)) {
    case "tally-off":
      return <TallyOff vm={vm} onRetry={() => void act("retry")} />;
    case "choose":
      return <ChooseCompanies vm={vm} onChoose={(guids) => void act("choose-companies", { guids })} />;
    default:
      return (
        <Dashboard
          api={api}
          agent={
            <Home
              vm={vm}
              onPause={() => void act("pause")}
              onResume={() => void act("resume")}
              onSyncNow={() => void act("sync-now")}
              update={payload.update ?? null}
              onCheckUpdate={() => void act("update-check")}
              onDownloadUpdate={() => void act("update-download")}
              onApplyComponents={() => void act("components-apply")}
              onInstallUpdate={() => void act("update-install").then((r) => setInstallBusy(r.ok && r.data === "busy"))}
              installBusy={installBusy}
              onBackup={backupReply("backup")}
              onRestore={backupReply("restore")}
              picker={
                <CompanyPicker
                  key={(payload.selected ?? []).join(",") + "|" + payload.companies.map((c) => c.guid).join(",")}
                  all={payload.companies}
                  selected={payload.selected ?? payload.companies.map((c) => c.guid)}
                  onSave={(guids) => void act("choose-companies", { guids })}
                />
              }
              pin={
                payload.pinSet === null || payload.pinSet === undefined ? undefined : (
                  <PinPanel
                    key={String(payload.pinSet)}
                    pinSet={payload.pinSet}
                    onSave={async (pin, current) => {
                      const r = await api.act("set-pin", { pin, current });
                      return r.ok ? null : r.error;
                    }}
                  />
                )
              }
              activity={<ActivityPanel load={() => api.getActivity()} />}
            />
          }
        />
      );
  }
}

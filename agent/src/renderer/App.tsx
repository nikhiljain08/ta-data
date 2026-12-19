import { useEffect, useState } from "react";
import type { AgentState } from "../main/controller";
import type { PreloadApi, StatePayload, UpdatePayload } from "../main/ipc";
import { ChooseCompanies } from "./ChooseCompanies";
import { Dashboard } from "./dashboard/Dashboard";
import { Home } from "./Home";
import { TallyOff } from "./TallyOff";
import type { ViewModel } from "./types";

export type ScreenName = "tally-off" | "choose" | "home";
export type Progress = Record<string, { done: number; total: number }>;

export function screenFor(state: AgentState): ScreenName {
  if (state === "tally-not-found") return "tally-off";
  if (state === "choose-companies") return "choose";
  return "home";
}

export function toViewModel(p: StatePayload, progress: Progress, error?: string): ViewModel {
  const chosen = p.selected === null ? p.companies : p.companies.filter((c) => p.selected?.includes(c.guid));
  const list = p.state === "choose-companies" ? p.companies : chosen;
  return {
    state: p.state,
    error,
    companies: list.map((c) => {
      const pr = progress[c.guid];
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

export function App({ api }: { api: PreloadApi }) {
  const [payload, setPayload] = useState<StatePayload | null>(null);
  const [progress, setProgress] = useState<Progress>({});
  const [error, setError] = useState<string>();
  const [update, setUpdate] = useState<UpdatePayload | null>(null);
  const [installBusy, setInstallBusy] = useState(false);

  useEffect(() => {
    const apply = (p: StatePayload): void => {
      setPayload(p);
      if (p.update !== undefined) setUpdate(p.update);
      setError(undefined);
    };
    api.onState(apply);
    // The first state change can happen before this window finished loading, so ask for the current one.
    void api.getState().then(apply).catch(() => {});
    api.onUpdateState((u) => {
      setUpdate(u);
      if (u.state.kind !== "ready") setInstallBusy(false);
    });
    api.onProgress((e) => {
      const p = e as { guid: string; done: number; total: number };
      setProgress((m) => ({ ...m, [p.guid]: { done: p.done, total: p.total } }));
    });
  }, [api]);

  if (payload === null) return null;
  const vm = toViewModel(payload, progress, error);
  switch (screenFor(payload.state)) {
    case "tally-off":
      return <TallyOff vm={vm} onRetry={() => void api.retry()} />;
    case "choose":
      return <ChooseCompanies vm={vm} onChoose={(g) => void api.chooseCompanies(g)} />;
    default:
      return (
        <Dashboard
          api={api}
          agent={
        <Home
          vm={vm}
          onPause={() => void api.pause()}
          onResume={() => void api.resume()}
          onSyncNow={() => void api.syncNow()}
          update={update}
          onCheckUpdate={() => void api.checkForUpdates()}
          onDownloadUpdate={() => void api.downloadUpdate()}
          onInstallUpdate={() => void api.installUpdate().then((r) => setInstallBusy(r === "busy"))}
          installBusy={installBusy}
          onBackup={(p) => api.backupData(p)}
          onRestore={(p) => api.restoreData(p)}
        />
          }
        />
      );
  }
}

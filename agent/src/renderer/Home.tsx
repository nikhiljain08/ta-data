import type { ReactNode } from "react";
import type { BackupReply, UpdatePayload } from "../main/agent-api";
import { BackupPanel } from "./BackupPanel";
import { UpdateBar } from "./UpdateBar";
import type { ViewModel } from "./types";

interface Props {
  vm: ViewModel;
  onPause: () => void;
  onResume: () => void;
  onSyncNow: () => void;
  update?: UpdatePayload | null;
  onCheckUpdate?: () => void;
  onInstallUpdate?: () => void;
  onDownloadUpdate?: () => void;
  installBusy?: boolean;
  /** What the agent has been asking Tally, with outcomes. Shown on the website only. */
  activity?: ReactNode;
  /** Choose which open companies to sync. */
  picker?: ReactNode;
  onBackup?: (passphrase: string) => Promise<BackupReply>;
  onRestore?: (passphrase: string) => Promise<BackupReply>;
}

export function Home({ vm, onPause, onResume, onSyncNow, update = null, onCheckUpdate = () => {}, onInstallUpdate = () => {}, onDownloadUpdate = () => {}, installBusy = false, activity, picker, onBackup, onRestore }: Props) {
  const paused = vm.state === "paused";
  const busy = vm.state === "tally-busy";
  return (
    <div className="home">
      <header>
        <div className="brand">TallySync</div>
        <div className="bar">
          {busy ? <span className="chip warn">Tally busy</span> : paused ? <span className="chip">Paused</span> : <span className="chip ok">Tally online</span>}
          <button type="button" onClick={paused ? onResume : onPause}>
            {paused ? "Resume" : "Pause"}
          </button>
          <button type="button" onClick={onSyncNow}>
            Sync now
          </button>
        </div>
      </header>
      <table>
        <thead>
          <tr>
            <th>Company</th>
            <th>Status</th>
            <th>Last sync</th>
            <th>Records</th>
          </tr>
        </thead>
        <tbody>
          {vm.companies.map((c) => (
            <tr key={c.guid}>
              <td>{c.name}</td>
              <td>
                {c.progress !== undefined ? (
                  <div>
                    <span className="chip info">Syncing vouchers</span>
                    <div className="track" role="progressbar" aria-label={`${c.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={c.progress}>
                      <div className="fill" style={{ width: `${c.progress}%` }} />
                    </div>
                  </div>
                ) : (
                  <span className="chip ok">{c.status}</span>
                )}
              </td>
              <td>{c.lastSync}</td>
              <td>{c.records.toLocaleString("en-IN")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {picker}
      {activity}
      {onBackup !== undefined && onRestore !== undefined ? <BackupPanel onBackup={onBackup} onRestore={onRestore} /> : null}
      <UpdateBar update={update} onCheck={onCheckUpdate} onInstall={onInstallUpdate} onDownload={onDownloadUpdate} busy={installBusy} />
    </div>
  );
}

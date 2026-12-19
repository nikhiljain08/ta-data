import type { ReactNode } from "react";
import type { BackupReply, UpdatePayload } from "../main/agent-api";
import { Button } from "./ui/button";
import { Badge } from "./ui/badge";
import { Progress } from "./ui/progress";
import { BackupPanel } from "./BackupPanel";
import { UpdateBar } from "./UpdateBar";
import type { ViewModel } from "./types";

interface Props {
  vm: ViewModel;
  onPause: () => void;
  onResume: () => void;
  onSyncNow: () => void;
  update?: UpdatePayload | null;
  onApplyComponents?: () => void;
  onCheckUpdate?: () => void;
  onInstallUpdate?: () => void;
  onDownloadUpdate?: () => void;
  installBusy?: boolean;
  /** What the agent has been asking Tally, with outcomes. Shown on the website only. */
  activity?: ReactNode;
  /** Choose which open companies to sync. */
  picker?: ReactNode;
  /** Sign-in PIN settings. */
  pin?: ReactNode;
  onBackup?: (passphrase: string) => Promise<BackupReply>;
  onRestore?: (passphrase: string) => Promise<BackupReply>;
}

export function Home({ vm, onPause, onResume, onSyncNow, update = null, onCheckUpdate = () => {}, onInstallUpdate = () => {}, onDownloadUpdate = () => {}, onApplyComponents = () => {}, installBusy = false, activity, picker, pin, onBackup, onRestore }: Props) {
  const paused = vm.state === "paused";
  const busy = vm.state === "tally-busy";
  return (
    <div className="home">
      <header>
        <div className="brand">TallySync</div>
        <div className="bar">
          {busy ? <Badge tone="warn">Tally busy</Badge> : paused ? <Badge>Paused</Badge> : <Badge tone="ok">Tally online</Badge>}
          <Button variant="outline" onClick={paused ? onResume : onPause}>
            {paused ? "Resume" : "Pause"}
          </Button>
          <Button onClick={onSyncNow}>Sync now</Button>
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
                  <div className="grid gap-1.5">
                    <Badge tone="info">Syncing vouchers</Badge>
                    <Progress label={`${c.name} progress`} value={c.progress} />
                  </div>
                ) : (
                  <Badge tone="ok">{c.status}</Badge>
                )}
              </td>
              <td>{c.lastSync}</td>
              <td>{c.records.toLocaleString("en-IN")}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {picker}
      {pin}
      {activity}
      {onBackup !== undefined && onRestore !== undefined ? <BackupPanel onBackup={onBackup} onRestore={onRestore} /> : null}
      <UpdateBar update={update} onCheck={onCheckUpdate} onInstall={onInstallUpdate} onDownload={onDownloadUpdate} onApplyComponents={onApplyComponents} busy={installBusy} />
    </div>
  );
}

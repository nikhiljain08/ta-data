import { useState } from "react";
import type { BackupReply } from "../main/agent-api";

interface Props {
  onBackup: (passphrase: string) => Promise<BackupReply>;
  onRestore: (passphrase: string) => Promise<BackupReply>;
}

export function BackupPanel({ onBackup, onRestore }: Props) {
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BackupReply | null>(null);
  const run = (f: (p: string) => Promise<BackupReply>) => () => {
    setBusy(true);
    setResult(null);
    void f(passphrase)
      .then(setResult)
      .catch(() => setResult({ ok: false, error: "Something went wrong." }))
      .finally(() => setBusy(false));
  };
  return (
    <section className="backup" aria-label="Backup">
      <h2>Backup</h2>
      <p>Save an encrypted copy of your data, or bring one back. The passphrase is never stored: if you lose it the backup cannot be opened.</p>
      <label className="field">
        Backup passphrase
        <input type="password" value={passphrase} onChange={(e) => setPassphrase(e.target.value)} autoComplete="off" minLength={8} />
      </label>
      <div className="actions">
        <button type="button" disabled={busy || passphrase.length < 8} onClick={run(onBackup)}>
          Back up…
        </button>
        <button type="button" disabled={busy || passphrase.length < 8} onClick={run(onRestore)}>
          Restore…
        </button>
      </div>
      {result === null ? null : (
        <p role={result.ok ? "status" : "alert"} className={result.ok ? "hint" : "error"}>
          {result.ok ? result.message : result.error}
        </p>
      )}
    </section>
  );
}

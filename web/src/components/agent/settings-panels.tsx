"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { Lock } from "lucide-react";
import { agentCall, useAgentState, useAct, Backup, Chip, Pin, Updates, btn, card, type AgentSnapshot } from "@/components/agent-panel";
import { RemoteAccessCard, RemoteSettings } from "@/components/agent/remote-access";
import { StateBlock } from "@/components/ui/state-block";

export function AboutView({ version, port, mode, layers }: { version?: string; port: string; mode?: string; layers?: { runtime: string; agent: string; web: string | null } }) {
  const row = (k: string, v: string) => (<div className="flex justify-between gap-4 border-t border-border py-2 first:border-0"><dt className="text-muted-foreground">{k}</dt><dd className="text-right text-foreground">{v}</dd></div>);
  return (
    <section className={card} aria-label="About">
      <h3 className="text-sm font-semibold text-foreground">About</h3>
      <dl className="text-sm">
        {layers ? (
          <>
            {row("Website", layers.web ?? "starting")}
            {row("Sync and calculations", layers.agent)}
            {row("App", layers.runtime)}
          </>
        ) : row("Version", version ?? "unknown")}
        {row("App updates", mode === "manual" ? "Manual: you download the installer yourself" : mode ? "Automatic" : "unknown")}
        {row("This website runs on", port ? `127.0.0.1, port ${port}` : "127.0.0.1")}
        {row("Data folder", "Held in TallySync's own app-data folder on this computer, encrypted")}
        {row("Tally", "Sync only reads. Tally changes only when you import from Excel and confirm.")}
      </dl>
    </section>
  );
}

export function LockNowView({ pinSet, onLock }: { pinSet: boolean | null | undefined; onLock: () => void }) {
  return (
    <section className={card} aria-label="Lock">
      <h3 className="text-sm font-semibold text-foreground">Lock now</h3>
      {pinSet ? (
        <>
          <p className="text-xs text-muted-foreground">Sign out of this website. The PIN is asked for again next time.</p>
          <button className={`${btn} inline-flex items-center gap-1.5`} onClick={onLock}><Lock aria-hidden className="h-3.5 w-3.5" /> Lock now</button>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">Set a PIN above to be able to lock this website.</p>
      )}
    </section>
  );
}

export function RemovePinView({ onRemove }: { onRemove: (current: string) => Promise<string | null> }) {
  const [current, setCurrent] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <section className={card} aria-label="Remove PIN">
      <h3 className="text-sm font-semibold text-foreground">Remove PIN</h3>
      <p className="text-xs text-muted-foreground">Anyone who can open this computer&#8217;s browser will be able to read your accounts. Enter your current PIN to remove it.</p>
      <div className="flex max-w-72 items-end gap-2">
        <label className="grid flex-1 gap-1 text-xs text-muted-foreground">Current PIN
          <input className="h-8 rounded-md border border-border bg-background px-2 text-sm" type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <button className={`${btn} whitespace-nowrap`} disabled={current === ""} onClick={() => void onRemove(current).then((err) => { setMsg(err); if (err === null) setCurrent(""); })}>Remove PIN</button>
      </div>
      {msg && <p role="alert" className="text-xs text-danger">{msg}</p>}
    </section>
  );
}

export function BackupWarning() {
  return (
    <p role="note" className="rounded-md border border-[var(--warning)] bg-warning px-3 py-2 text-xs text-warning">
      Keep your backup passphrase somewhere safe. It is never stored, and a backup cannot be opened without it. We cannot recover it for you.
    </p>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="text-base font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

export function SettingsSection() {
  const { data: s, error, refetch } = useAgentState();
  const { act } = useAct();
  const port = useSyncExternalStore(() => () => undefined, () => window.location.port, () => "");
  if (!s) return error ? <StateBlock kind="error" title="TallySync is not answering" hint={error.message} /> : null;
  const lock = () => void agentCall("sign-out").then(() => window.location.assign("/"));
  if (s.remote === true) return <RemoteSettings onLock={lock} />;
  const savePin = async (pin: string, current: string) => { const r = await agentCall<unknown>("set-pin", { pin, current }); void refetch(); return r.ok ? null : r.error; };
  const removePin = async (current: string) => { const r = await agentCall<unknown>("clear-pin", { current }); void refetch(); return r.ok ? null : r.error; };
  const hasPinControls = s.pinSet !== null && s.pinSet !== undefined;
  return (
    <div className="space-y-8">
      <Group title="Who can open this website">
        {hasPinControls && <Pin key={String(s.pinSet)} pinSet={s.pinSet === true} onSave={savePin} />}
        <LockNowView pinSet={s.pinSet} onLock={lock} />
        {s.pinSet === true && s.remoteAccess?.on !== true && <RemovePinView onRemove={removePin} />}
      </Group>
      {s.remoteAccess && (
        <Group title="Open it on your phone">
          <RemoteAccessCard key={String(s.remoteAccess.on)} r={s.remoteAccess} pinSet={s.pinSet === true} call={async (name, body) => { const r = await agentCall<unknown>(name, body); void refetch(); return r.ok ? null : r.error; }} />
        </Group>
      )}
      <Group title="Your data">
        <Backup />
        <BackupWarning />
      </Group>
      <Group title="This copy of TallySync">
        {s.update ? <UpdatesBlock u={s.update} act={act} /> : null}
        <AboutView version={s.update?.version} mode={s.update?.mode} layers={s.update?.layers} port={port} />
      </Group>
    </div>
  );
}

function UpdatesBlock({ u, act }: { u: NonNullable<AgentSnapshot["update"]>; act: (n: string) => Promise<unknown> }) {
  return (
    <div className="space-y-2">
      {u.mode === "manual" && <p className="text-xs text-muted-foreground"><Chip tone="info">Manual updates</Chip> {u.components && u.components.kind !== "off" ? "New versions of the website and of sync are installed from here when you ask. A new version of the app itself has to be downloaded and installed by you." : "This copy does not update itself. When a new version is available, use Download update and install it yourself."}</p>}
      <Updates u={u} act={act as never} />
    </div>
  );
}

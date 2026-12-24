"use client";

import { useState, useSyncExternalStore } from "react";
import { Lock, TriangleAlert } from "lucide-react";
import { agentCall, useAgentState, useAct, Backup, Chip, Pin, Updates, type AgentSnapshot } from "@/components/agent-panel";
import { RemoteAccessCard, RemoteSettings } from "@/components/agent/remote-access";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StateBlock } from "@/components/ui/state-block";

export function AboutView({ version, port, mode, layers, order }: { version?: string; port: string; mode?: string; layers?: { runtime: string; agent: string; web: string | null }; order?: number }) {
  const row = (k: string, v: string) => (<div className="flex flex-wrap justify-between gap-x-6 gap-y-0.5 border-t border-border px-4 py-3 first:border-0"><dt className="text-muted-foreground">{k}</dt><dd className="max-w-xs font-semibold text-foreground sm:text-right">{v}</dd></div>);
  return (
    <Panel label="About" order={order}>
      <PanelHeader title="About" />
      <dl className="mt-3 rounded-2xl bg-surface text-sm">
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
    </Panel>
  );
}

export function LockNowView({ pinSet, onLock, order }: { pinSet: boolean | null | undefined; onLock: () => void; order?: number }) {
  if (!pinSet) {
    return (
      <Panel label="Lock" order={order}>
        <PanelHeader title="Lock now" note="Set a PIN above to be able to lock this website." />
      </Panel>
    );
  }
  return (
    <Panel label="Lock" order={order} tone="iris" className="flex flex-wrap items-center justify-between gap-4">
      <div className="min-w-0 flex-1 basis-56">
        <h2 className="text-lg font-extrabold tracking-tight">Lock now</h2>
        <p className="mt-1 text-xs">Sign out of this website. The PIN is asked for again next time.</p>
      </div>
      <Button className="bg-white text-iris hover:bg-white/90" onClick={onLock}><Lock aria-hidden /> Lock now</Button>
    </Panel>
  );
}

export function RemovePinView({ onRemove, order }: { onRemove: (current: string) => Promise<string | null>; order?: number }) {
  const [current, setCurrent] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <Panel label="Remove PIN" order={order}>
      <PanelHeader title="Remove PIN" note={<>Anyone who can open this computer&#8217;s browser will be able to read your accounts. Enter your current PIN to remove it.</>} />
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Field label="Current PIN" wrapClassName="max-w-72 flex-1 basis-40" type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={current} onChange={(e) => setCurrent(e.target.value)} />
        <Button variant="outline" disabled={current === ""} onClick={() => void onRemove(current).then((err) => { setMsg(err); if (err === null) setCurrent(""); })}>Remove PIN</Button>
      </div>
      {msg && <p role="alert" className="mt-3 text-xs text-danger">{msg}</p>}
    </Panel>
  );
}

export function BackupWarning() {
  return <Notice role="note" icon={<TriangleAlert />}>Keep your backup passphrase somewhere safe. It is never stored, and a backup cannot be opened without it. We cannot recover it for you.</Notice>;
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
    <div className="grid items-start gap-4 xl:grid-cols-2 [&>*]:min-w-0">
      <div className="space-y-4">
        {hasPinControls && <Pin order={0} key={String(s.pinSet)} pinSet={s.pinSet === true} onSave={savePin} />}
        <LockNowView order={1} pinSet={s.pinSet} onLock={lock} />
        {s.pinSet === true && s.remoteAccess?.on !== true && <RemovePinView order={2} onRemove={removePin} />}
        <Backup order={3}><BackupWarning /></Backup>
        {s.update ? <UpdatesBlock u={s.update} act={act} /> : null}
      </div>
      <div className="space-y-4">
        {s.remoteAccess && <RemoteAccessCard order={1} key={String(s.remoteAccess.on)} r={s.remoteAccess} pinSet={s.pinSet === true} call={async (name, body) => { const r = await agentCall<unknown>(name, body); void refetch(); return r.ok ? null : r.error; }} />}
        <AboutView order={2} version={s.update?.version} mode={s.update?.mode} layers={s.update?.layers} port={port} />
      </div>
    </div>
  );
}

function UpdatesBlock({ u, act }: { u: NonNullable<AgentSnapshot["update"]>; act: (n: string) => Promise<unknown> }) {
  return (
    <Updates
      order={4}
      u={u}
      act={act as never}
      note={u.mode === "manual" && (
        <div className="mt-3 space-y-2 text-xs text-muted-foreground">
          <Chip tone="info">Manual updates</Chip>
          <p>{u.components && u.components.kind !== "off" ? "New versions of the website and of sync are installed from here when you ask. A new version of the app itself has to be downloaded and installed by you." : "This copy does not update itself. When a new version is available, use Download update and install it yourself."}</p>
        </div>
      )}
    />
  );
}

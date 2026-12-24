"use client";

import { useState } from "react";
import { Lock, Smartphone } from "lucide-react";
import { Chip, StepList, type RemoteAccess } from "@/components/agent-panel";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { formatAgo } from "@/lib/format/date";

type Call = (name: string, body?: unknown) => Promise<string | null>;

const Command = ({ children, onPanel = false }: { children: string; onPanel?: boolean }) => <code className={`block w-fit max-w-full overflow-x-auto rounded-xl px-3 py-2 text-xs font-semibold text-foreground ${onPanel ? "bg-surface" : "bg-muted"}`}>{children}</code>;

/** Remote access through Tailscale (D72): off by default, turned on here with the PIN. */
export function RemoteAccessCard({ r, pinSet, call, order }: { r: RemoteAccess; pinSet: boolean; call: Call; order?: number }) {
  const [host, setHost] = useState(r.host);
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const run = (name: string, body?: unknown) => void call(name, body).then((err) => { setMsg(err); if (err === null) setPin(""); });
  return (
    <Panel label="Remote access" order={order}>
      <PanelHeader title="Remote access" action={<Chip tone={r.on ? "ok" : "info"}>{r.on ? "On" : "Off"}</Chip>} />
      <p className="mt-1 text-xs text-muted-foreground">See your accounts on your own phone through Tailscale, a private network between your devices. Your phone can look and press Sync now. Nothing in Tally or in these settings can be changed from it. This computer must be on.</p>
      {r.on ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm font-semibold text-foreground">On your phone, with Tailscale on, open:</p>
          <Command onPanel>{`https://${r.host}`}</Command>
          <p className="text-xs text-muted-foreground">It does not open? Run this once on this computer:</p>
          <Command onPanel>{`tailscale serve --bg ${r.port}`}</Command>
          <h3 className="pt-1 text-sm font-bold text-foreground">Signed-in devices</h3>
          {r.devices.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
            <ul className="space-y-2">
              {r.devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 rounded-2xl bg-surface px-3 py-2.5 text-sm">
                  <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-full bg-iris-light text-iris-foreground"><Smartphone className="size-4" /></span>
                  <div className="min-w-0 flex-1">
                    <p className="font-bold text-foreground">{d.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{d.login}, last seen {formatAgo(new Date(d.seen).toISOString())}</p>
                  </div>
                  <Button variant="outline" size="sm" aria-label={`Sign out ${d.name}, ${d.login}`} onClick={() => run("remote-sign-out", { id: d.id })}>Sign out</Button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {r.devices.length > 1 && <Button variant="outline" onClick={() => run("remote-sign-out")}>Sign out all devices</Button>}
            <Button variant="outline" onClick={() => run("remote-off")}>Turn off remote access</Button>
          </div>
        </div>
      ) : !pinSet ? (
        <p className="mt-4 rounded-2xl bg-surface px-4 py-3 text-sm text-foreground">Set a sign-in PIN of at least 6 digits first.</p>
      ) : (
        <div className="mt-4 space-y-4">
          <StepList steps={[
            "Install Tailscale on this computer and on your phone. Sign in to both with the same account.",
            <div key="run" className="space-y-2"><p>On this computer, open Command Prompt and run:</p><Command>{`tailscale serve --bg ${r.port}`}</Command></div>,
            "It shows an address that ends in .ts.net. Enter it here.",
          ]} />
          <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); run("remote-on", { host, pin }); }}>
            <Field label="Address from Tailscale" type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="my-pc.tail1234.ts.net" value={host} onChange={(e) => setHost(e.target.value)} />
            <Field label="Your sign-in PIN (at least 6 digits)" type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={pin} onChange={(e) => setPin(e.target.value)} />
            <div className="sm:col-span-2"><Button type="submit" disabled={host.trim() === "" || pin === ""}>Turn on remote access</Button></div>
          </form>
        </div>
      )}
      {msg && <p role="alert" className="mt-3 text-xs text-danger">{msg}</p>}
    </Panel>
  );
}

/** All that Settings has on another device. */
export function RemoteSettings({ onLock }: { onLock: () => void }) {
  return (
    <Panel label="This device" order={0} className="max-w-2xl">
      <PanelHeader title="You are on another device" note="The PIN, backup, updates and phone access are changed on the computer where TallySync runs." />
      <Button variant="outline" className="mt-4" onClick={onLock}><Lock aria-hidden /> Sign out this device</Button>
    </Panel>
  );
}

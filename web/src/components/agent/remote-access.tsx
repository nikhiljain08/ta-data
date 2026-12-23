"use client";

import { useState } from "react";
import { Lock, Smartphone } from "lucide-react";
import { btn, card, Chip, input, primary, type RemoteAccess } from "@/components/agent-panel";
import { formatAgo } from "@/lib/format/date";

type Call = (name: string, body?: unknown) => Promise<string | null>;
const label = "grid gap-1 text-xs text-muted-foreground";

const Command = ({ children }: { children: string }) => <code className="block w-fit max-w-full overflow-x-auto rounded-md bg-muted px-2 py-1 text-xs text-foreground">{children}</code>;

/** Remote access through Tailscale (D72): off by default, turned on here with the PIN. */
export function RemoteAccessCard({ r, pinSet, call }: { r: RemoteAccess; pinSet: boolean; call: Call }) {
  const [host, setHost] = useState(r.host);
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const run = (name: string, body?: unknown) => void call(name, body).then((err) => { setMsg(err); if (err === null) setPin(""); });
  return (
    <section className={card} aria-label="Remote access">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-sm font-semibold text-foreground">Remote access</h3>
        <Chip tone={r.on ? "ok" : "info"}>{r.on ? "On" : "Off"}</Chip>
      </div>
      <p className="text-xs text-muted-foreground">See your accounts on your own phone through Tailscale, a private network between your devices. Your phone can look and press Sync now. Nothing in Tally or in these settings can be changed from it. This computer must be on.</p>
      {r.on ? (
        <>
          <p className="text-sm text-foreground">On your phone, with Tailscale on, open:</p>
          <Command>{`https://${r.host}`}</Command>
          <p className="text-xs text-muted-foreground">It does not open? Run this once on this computer:</p>
          <Command>{`tailscale serve --bg ${r.port}`}</Command>
          <h4 className="pt-1 text-xs font-semibold text-foreground">Signed-in devices</h4>
          {r.devices.length === 0 ? <p className="text-sm text-muted-foreground">None yet.</p> : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {r.devices.map((d) => (
                <li key={d.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                  <Smartphone aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground">{d.name}</p>
                    <p className="truncate text-xs text-muted-foreground">{d.login}, last seen {formatAgo(new Date(d.seen).toISOString())}</p>
                  </div>
                  <button className={btn} aria-label={`Sign out ${d.name}, ${d.login}`} onClick={() => run("remote-sign-out", { id: d.id })}>Sign out</button>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap gap-2">
            {r.devices.length > 1 && <button className={btn} onClick={() => run("remote-sign-out")}>Sign out all devices</button>}
            <button className={btn} onClick={() => run("remote-off")}>Turn off remote access</button>
          </div>
        </>
      ) : !pinSet ? (
        <p className="text-sm text-muted-foreground">Set a sign-in PIN of at least 6 digits above first.</p>
      ) : (
        <>
          <ol className="list-decimal space-y-2 pl-5 text-sm text-foreground">
            <li>Install Tailscale on this computer and on your phone. Sign in to both with the same account.</li>
            <li>On this computer, open Command Prompt and run:<Command>{`tailscale serve --bg ${r.port}`}</Command></li>
            <li>It shows an address that ends in .ts.net. Enter it here.</li>
          </ol>
          <form className="grid max-w-96 gap-3" onSubmit={(e) => { e.preventDefault(); run("remote-on", { host, pin }); }}>
            <label className={label}>Address from Tailscale
              <input className={input} type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} placeholder="my-pc.tail1234.ts.net" value={host} onChange={(e) => setHost(e.target.value)} />
            </label>
            <label className={label}>Your sign-in PIN (at least 6 digits)
              <input className={input} type="password" inputMode="numeric" autoComplete="off" maxLength={12} value={pin} onChange={(e) => setPin(e.target.value)} />
            </label>
            <div><button type="submit" className={primary} disabled={host.trim() === "" || pin === ""}>Turn on remote access</button></div>
          </form>
        </>
      )}
      {msg && <p role="alert" className="text-xs text-danger">{msg}</p>}
    </section>
  );
}

/** All that Settings has on another device. */
export function RemoteSettings({ onLock }: { onLock: () => void }) {
  return (
    <section className={card} aria-label="This device">
      <h2 className="text-sm font-semibold text-foreground">You are on another device</h2>
      <p className="text-xs text-muted-foreground">The PIN, backup, updates and phone access are changed on the computer where TallySync runs.</p>
      <button className={`${btn} inline-flex items-center gap-1.5`} onClick={onLock}><Lock aria-hidden className="h-3.5 w-3.5" /> Sign out this device</button>
    </section>
  );
}

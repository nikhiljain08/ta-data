"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

// The agent's own control API, same origin as this page (the cookie from the PIN sign-in rides along).
type Reply<T> = { ok: true; data: T } | { ok: false; error: string };
type UpdateState =
  | { kind: "idle"; note?: string } | { kind: "checking" } | { kind: "downloading"; percent: number } | { kind: "ready"; version: string }
  | { kind: "error"; message: string } | { kind: "upToDate" } | { kind: "available"; version: string; url: string };
type Components =
  | { kind: "available"; plan: { component: string; version: string }[] } | { kind: "applying"; step: string }
  | { kind: "applied"; items: { component: string; version: string }[] } | { kind: "error"; message: string } | { kind: string };
export type AgentState = "tally-not-found" | "choose-companies" | "syncing" | "idle" | "paused" | "tally-busy";
export type AgentSnapshot = {
  state: AgentState;
  companies: { guid: string; name: string }[];
  selected: string[] | null;
  progress: Record<string, { done: number; total: number; entity?: string }>;
  update?: { state: UpdateState; version: string; mode: string; components?: Components; layers?: { runtime: string; agent: string; web: string | null } };
  pinSet?: boolean | null;
  /** This browser is on another device, through Tailscale (D72). */
  remote?: boolean;
  /** Only on the computer itself. Missing with an older agent. */
  remoteAccess?: RemoteAccess;
};
export type RemoteAccess = { on: boolean; host: string; port: number; devices: { id: string; name: string; login: string; created: number; seen: number }[] };
type Activity = { at: string; id: string; detail: string; ms: number; bytesIn: number; outcome: string };

export async function agentCall<T>(name: string, body?: unknown, get = false): Promise<Reply<T>> {
  try {
    const res = await fetch(`/api/${name}`, {
      method: get ? "GET" : "POST",
      credentials: "same-origin",
      ...(get ? {} : { headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }),
    });
    if (res.status === 401) return { ok: false, error: ["127.0.0.1", "localhost"].includes(window.location.hostname) ? "Signed out. Open TallySync from the tray icon again." : "Signed out. Reload this page and enter the PIN." };
    return (await res.json()) as Reply<T>;
  } catch {
    return { ok: false, error: "TallySync is not running. Start it, then reload." };
  }
}

export function useAgentState() {
  return useQuery({
    queryKey: ["agent-state"],
    queryFn: async () => {
      const r = await agentCall<AgentSnapshot>("state", undefined, true);
      if (!r.ok) throw new Error(r.error);
      return r.data;
    },
    refetchInterval: 2000,
    staleTime: 0,
  });
}

export const card = "rounded-xl border border-border bg-card p-4 space-y-3";
export const btn = "h-8 rounded-md border border-border bg-background px-3 text-sm hover:bg-muted disabled:opacity-50";
export const primary = "h-8 rounded-md bg-primary px-3 text-sm text-primary-foreground hover:opacity-90 disabled:opacity-50";
export const input = "h-8 rounded-md border border-border bg-background px-2 text-sm";

export function Chip({ tone, children }: { tone: "ok" | "warn" | "bad" | "info"; children: React.ReactNode }) {
  const t = { ok: "bg-success text-success", warn: "bg-warning text-warning", bad: "bg-danger text-danger", info: "bg-muted text-muted-foreground" }[tone];
  return <span className={cn("rounded-full px-2 py-0.5 text-xs", t)}>{children}</span>;
}

export function Companies({ all, selected, onSave, first }: { all: { guid: string; name: string }[]; selected: string[]; onSave: (g: string[]) => void; first?: boolean }) {
  const [picked, setPicked] = useState<Set<string>>(new Set(selected));
  const toggle = (g: string) => setPicked((p) => { const n = new Set(p); if (!n.delete(g)) n.add(g); return n; });
  const same = picked.size === selected.length && selected.every((g) => picked.has(g));
  return (
    <section className={card} aria-label="Companies">
      <h3 className="text-sm font-semibold text-foreground">{first ? "Choose companies to sync" : "Companies in Tally"}</h3>
      <p className="text-xs text-muted-foreground">{first ? "Pick the companies to read from Tally. You can change this later. The first sync can take several minutes." : "Tick the companies to sync. A newly ticked company starts its first sync right away."}</p>
      <ul className="space-y-1">
        {all.map((c) => (
          <li key={c.guid}>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={picked.has(c.guid)} onChange={() => toggle(c.guid)} /> {c.name}
            </label>
          </li>
        ))}
      </ul>
      <button className={primary} disabled={(!first && same) || picked.size === 0} onClick={() => onSave([...picked])}>
        {first ? `Start sync for ${picked.size} ${picked.size === 1 ? "company" : "companies"}` : "Save companies"}
      </button>
    </section>
  );
}

export function TallyOff({ onRetry }: { onRetry: () => void }) {
  return (
    <section className={card}>
      <Chip tone="warn">Tally not reachable</Chip>
      <h3 className="text-sm font-semibold text-foreground">Turn on Tally&#8217;s connection</h3>
      <p className="text-xs text-muted-foreground">TallySync looked for Tally on port 9000 and got no answer. Menu names can differ slightly by version.</p>
      <ol className="list-decimal pl-5 text-sm space-y-1">
        <li>Open TallyPrime and open your company.</li>
        <li>Press F1 (Help), then choose Settings.</li>
        <li>Choose Connectivity.</li>
        <li>Set a port (use 9000).</li>
        <li>Turn the connection on.</li>
      </ol>
      <button className={primary} onClick={onRetry}>Check again</button>
    </section>
  );
}

export function Pin({ pinSet, onSave }: { pinSet: boolean; onSave: (pin: string, current: string) => Promise<string | null> }) {
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const valid = /^\d{4,12}$/.test(pin) && pin === again && (!pinSet || current !== "");
  const field = (label: string, v: string, set: (s: string) => void, ac: string) => (
    <label className="grid gap-1 text-xs text-muted-foreground">{label}
      <input className={input} type="password" inputMode="numeric" autoComplete={ac} maxLength={12} value={v} onChange={(e) => set(e.target.value)} />
    </label>
  );
  return (
    <section className={card} aria-label="Sign-in PIN">
      <h3 className="text-sm font-semibold text-foreground">Sign-in PIN</h3>
      <p className="text-xs text-muted-foreground">{pinSet ? "Opening this website asks for your PIN. You can change it here." : "Set a PIN so only you can open this website on this computer."}</p>
      <div className="grid max-w-72 gap-3">
        {pinSet && field("Current PIN", current, setCurrent, "off")}
        {field("New PIN (4 to 12 digits)", pin, setPin, "new-password")}
        {field("New PIN again", again, setAgain, "new-password")}
        <div>
          <button className={primary} disabled={!valid} onClick={() => void onSave(pin, current).then((err) => { setMsg(err === null ? { ok: true, text: "PIN saved." } : { ok: false, text: err }); if (err === null) { setCurrent(""); setPin(""); setAgain(""); } })}>
            {pinSet ? "Change PIN" : "Set PIN"}
          </button>
        </div>
        {msg && <p role={msg.ok ? "status" : "alert"} className={cn("text-xs", msg.ok ? "text-muted-foreground" : "text-danger")}>{msg.text}</p>}
      </div>
    </section>
  );
}

export function Backup() {
  const [pass, setPass] = useState("");
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (name: "backup" | "restore") => async () => {
    setBusy(true);
    setRes(null);
    const r = await agentCall<{ ok: boolean; message?: string; error?: string }>(name, { passphrase: pass });
    const d = r.ok ? r.data : { ok: false, error: r.error };
    setRes({ ok: d.ok, text: (d.ok ? d.message : d.error) ?? "" });
    setBusy(false);
  };
  return (
    <section className={card} aria-label="Backup">
      <h3 className="text-sm font-semibold text-foreground">Backup</h3>
      <p className="text-xs text-muted-foreground">Save an encrypted copy of your data, or bring one back.</p>
      <label className="grid max-w-72 gap-1 text-xs text-muted-foreground">Backup passphrase
        <input className={input} type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} />
      </label>
      <div className="flex gap-2">
        <button className={btn} disabled={busy || pass.length < 8} onClick={() => void run("backup")()}>Back up…</button>
        <button className={btn} disabled={busy || pass.length < 8} onClick={() => void run("restore")()}>Restore…</button>
      </div>
      {res && <p role={res.ok ? "status" : "alert"} className={cn("text-xs", res.ok ? "text-muted-foreground" : "text-danger")}>{res.text}</p>}
    </section>
  );
}

/** What each separately updated part is called on screen (D67). */
export const LAYER: Record<string, string> = { web: "website", agent: "sync and calculations", runtime: "app" };

export function Updates({ u, act }: { u: NonNullable<AgentSnapshot["update"]>; act: (n: string) => Promise<Reply<unknown>> }) {
  const s = u.state;
  const c = u.components;
  const text = s.kind === "checking" ? "Checking for updates" : s.kind === "downloading" ? `Downloading ${s.percent}%` : s.kind === "ready" ? "Update ready: restart to install" : s.kind === "error" ? "Could not check for updates" : s.kind === "upToDate" ? "Up to date" : s.kind === "idle" ? (s.note ?? "") : "";
  return (
    <section className={cn(card, "flex flex-wrap items-center gap-2")} aria-label="Updates">
      <span className="text-sm text-foreground">Version {u.version}</span>
      {s.kind === "available" && <Chip tone="info">Version {s.version} is available</Chip>}
      {text && <Chip tone="info">{text}</Chip>}
      {c?.kind === "available" && <><Chip tone="info">Upgrade available: {(c as { plan: { component: string; version: string }[] }).plan.map((p) => `${LAYER[p.component] ?? p.component} ${p.version}`).join(", ")}</Chip><button className={btn} onClick={() => void act("components-apply")}>Apply upgrade</button></>}
      {c?.kind === "applying" && <Chip tone="info">{(c as { step: string }).step}</Chip>}
      {c?.kind === "applied" && ((c as { items: { component: string }[] }).items.some((i) => i.component === "agent")
        ? <Chip tone="ok">Upgrade installed. TallySync is restarting.</Chip>
        : <><Chip tone="ok">Upgrade installed</Chip><button className={btn} onClick={() => window.location.reload()}>Reload to use it</button></>)}
      {c?.kind === "error" && <Chip tone="warn">{(c as { message: string }).message}</Chip>}
      {s.kind === "available" && <button className={btn} onClick={() => void act("update-download")}>Download update</button>}
      {s.kind === "ready" && u.mode !== "manual" && <button className={btn} onClick={() => void act("update-install")}>Restart and update</button>}
      <button className={btn} disabled={s.kind === "checking" || s.kind === "downloading"} onClick={() => void act("update-check")}>Check for updates</button>
    </section>
  );
}

export const OUTCOME: Record<string, { text: string; tone: "ok" | "warn" | "bad" }> = {
  ok: { text: "OK", tone: "ok" }, timeout: { text: "Timed out", tone: "bad" }, unreachable: { text: "Tally not reachable", tone: "bad" },
  "app-error": { text: "Tally error", tone: "bad" }, empty: { text: "Empty reply", tone: "warn" }, "too-large": { text: "Reply too large", tone: "bad" },
  blocked: { text: "Blocked (not read-only)", tone: "bad" }, error: { text: "Error", tone: "bad" },
};
const kb = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(1)} MB`);

export function ActivityLog() {
  const [rows, setRows] = useState<Activity[] | null>(null);
  useEffect(() => {
    let live = true;
    const run = () => void agentCall<Activity[]>("activity", undefined, true).then((r) => { if (live && r.ok) setRows(r.data); });
    run();
    const t = setInterval(() => document.visibilityState !== "hidden" && run(), 3000);
    return () => { live = false; clearInterval(t); };
  }, []);
  return (
    <section className={card} aria-label="Activity">
      <h3 className="text-sm font-semibold text-foreground">Activity</h3>
      <p className="text-xs text-muted-foreground">The last requests sent to Tally. Only reads. A slow or failed request shows here at once.</p>
      {rows === null ? null : rows.length === 0 ? <p className="text-sm text-muted-foreground">Nothing sent to Tally yet.</p> : (
        <div className="overflow-x-auto"><table className="w-full text-xs">
          <thead className="text-left text-muted-foreground"><tr><th scope="col" className="py-1 pr-3">Time</th><th scope="col" className="pr-3">Request</th><th scope="col" className="pr-3">Took</th><th scope="col" className="pr-3">Reply</th><th scope="col">Result</th></tr></thead>
          <tbody>{rows.map((r, i) => (
            <tr key={`${r.at}-${i}`} className="border-t border-border">
              <td className="py-1 pr-3">{new Date(r.at).toLocaleTimeString("en-IN")}</td>
              <td className="pr-3">{r.id}{r.detail && <span className="text-muted-foreground"> ({r.detail})</span>}</td>
              <td className="pr-3">{r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`}</td>
              <td className="pr-3">{kb(r.bytesIn)}</td>
              <td><Chip tone={(OUTCOME[r.outcome] ?? OUTCOME.error).tone}>{(OUTCOME[r.outcome] ?? OUTCOME.error).text}</Chip></td>
            </tr>))}</tbody>
        </table></div>
      )}
    </section>
  );
}

export function useAct() {
  const { refetch } = useAgentState();
  const [msg, setMsg] = useState<string>();
  const act = async (name: string, body?: unknown) => {
    const r = await agentCall<unknown>(name, body);
    setMsg(r.ok ? undefined : r.error);
    void refetch();
    return r;
  };
  return { act, msg };
}

export const WIZARD_KEY = "ts-wizard";
export const PIN_SKIPPED_KEY = "ts-pin-skipped";

// First run = no company chosen yet. That alone starts the guided setup at /welcome (a closed Tally later is NOT a first run: it only shows a bar).
// While the first sync runs, every page returns to /welcome until "Open the dashboard" is clicked.
export function SetupBanner() {
  const { data: s } = useAgentState();
  const pathname = usePathname();
  const router = useRouter();
  // Setup is done at the computer; a phone has nothing to choose there.
  const firstRun = !!s && s.selected === null && s.remote !== true;
  const [flag, setFlag] = useState(false);
  useEffect(() => {
    if (!s) return;
    if (firstRun) localStorage.setItem(WIZARD_KEY, "active");
    else if (s.state !== "syncing") localStorage.removeItem(WIZARD_KEY);
    setFlag(localStorage.getItem(WIZARD_KEY) === "active");
  }, [s, firstRun, pathname]);
  const goWelcome = firstRun || (flag && s?.state === "syncing");
  useEffect(() => {
    if (goWelcome && !pathname.startsWith("/welcome")) router.replace("/welcome");
  }, [goWelcome, pathname, router]);
  if (!s || goWelcome) return null;
  const cls = "block print:hidden bg-warning px-4 py-2 text-center text-sm text-warning";
  if (s.pinSet === false) return <Link href="/settings" className={cls}>Set a sign-in PIN so only you can open this website. Set it in Settings →</Link>;
  return null;
}

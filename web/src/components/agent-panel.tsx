"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Td, Th, WhiteTable, WhiteTableHead } from "@/components/ui/white-table";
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

const CHIP: Record<"ok" | "warn" | "bad" | "info", PillTone> = { ok: "success", warn: "warning", bad: "danger", info: "plain" };
/** A Pill whose text may be a whole sentence, so it wraps. */
export function Chip({ tone, children }: { tone: keyof typeof CHIP; children: React.ReactNode }) {
  return <Pill tone={CHIP[tone]} className="whitespace-normal">{children}</Pill>;
}

export function Companies({ all, selected, onSave, first, order }: { all: { guid: string; name: string }[]; selected: string[]; onSave: (g: string[]) => void; first?: boolean; order?: number }) {
  const [picked, setPicked] = useState<Set<string>>(new Set(selected));
  const toggle = (g: string) => setPicked((p) => { const n = new Set(p); if (!n.delete(g)) n.add(g); return n; });
  const same = picked.size === selected.length && selected.every((g) => picked.has(g));
  return (
    <Panel label="Companies" order={order}>
      <PanelHeader title={first ? "Choose companies to sync" : "Companies in Tally"} note={first ? "Pick the companies to read from Tally. You can change this later. The first sync can take several minutes." : "Tick the companies to sync. A newly ticked company starts its first sync right away."} />
      <ul className="my-4 space-y-2">
        {all.map((c) => (
          <li key={c.guid}>
            <label className={cn("flex min-h-11 cursor-pointer items-center gap-3 rounded-2xl bg-surface px-4 py-2 text-sm transition-colors", picked.has(c.guid) ? "font-bold text-foreground" : "text-muted-foreground hover:text-foreground")}>
              <input type="checkbox" className="size-[18px] shrink-0 cursor-pointer accent-[var(--iris)] dark:[color-scheme:dark]" checked={picked.has(c.guid)} onChange={() => toggle(c.guid)} /> {c.name}
            </label>
          </li>
        ))}
      </ul>
      <Button disabled={(!first && same) || picked.size === 0} onClick={() => onSave([...picked])}>
        {first ? `Start sync for ${picked.size} ${picked.size === 1 ? "company" : "companies"}` : "Save companies"}
      </Button>
    </Panel>
  );
}

const TALLY_STEPS = ["Open TallyPrime and open your company.", "Press F1 (Help), then choose Settings.", "Choose Connectivity.", "Set a port (use 9000).", "Turn the connection on."];

/** Numbered white rows: something to do, in order. */
export function StepList({ steps }: { steps: React.ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {steps.map((t, i) => (
        <li key={i} className="flex items-start gap-3 rounded-2xl bg-surface px-4 py-3 text-sm text-foreground">
          <span aria-hidden className="num flex size-6 shrink-0 items-center justify-center rounded-full bg-iris-light text-xs font-bold text-iris-foreground">{i + 1}</span>
          <div className="min-w-0 flex-1 space-y-2 pt-0.5">{t}</div>
        </li>
      ))}
    </ol>
  );
}

export function TallyOff({ onRetry, order }: { onRetry: () => void; order?: number }) {
  return (
    <Panel label="Turn on Tally's connection" order={order}>
      <PanelHeader title={<>Turn on Tally&#8217;s connection</>} note="TallySync looked for Tally on port 9000 and got no answer. Menu names can differ slightly by version." />
      <div className="mt-3"><Chip tone="warn">Tally not reachable</Chip></div>
      <div className="my-4"><StepList steps={TALLY_STEPS} /></div>
      <Button onClick={onRetry}>Check again</Button>
    </Panel>
  );
}

export function Pin({ pinSet, onSave, order }: { pinSet: boolean; onSave: (pin: string, current: string) => Promise<string | null>; order?: number }) {
  const [current, setCurrent] = useState("");
  const [pin, setPin] = useState("");
  const [again, setAgain] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const valid = /^\d{4,12}$/.test(pin) && pin === again && (!pinSet || current !== "");
  const field = (label: string, v: string, set: (s: string) => void, ac: string) => (
    <Field label={label} type="password" inputMode="numeric" autoComplete={ac} maxLength={12} value={v} onChange={(e) => set(e.target.value)} />
  );
  return (
    <Panel label="Sign-in PIN" order={order}>
      <PanelHeader title="Sign-in PIN" note={pinSet ? "Opening this website asks for your PIN. You can change it here." : "Set a PIN so only you can open this website on this computer."} />
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        {pinSet && <div className="sm:col-span-2 sm:w-1/2 sm:pr-1.5">{field("Current PIN", current, setCurrent, "off")}</div>}
        {field("New PIN (4 to 12 digits)", pin, setPin, "new-password")}
        {field("New PIN again", again, setAgain, "new-password")}
      </div>
      <Button className="mt-4" disabled={!valid} onClick={() => void onSave(pin, current).then((err) => { setMsg(err === null ? { ok: true, text: "PIN saved." } : { ok: false, text: err }); if (err === null) { setCurrent(""); setPin(""); setAgain(""); } })}>
        {pinSet ? "Change PIN" : "Set PIN"}
      </Button>
      {msg && <p role={msg.ok ? "status" : "alert"} className={cn("mt-3 text-xs", msg.ok ? "text-muted-foreground" : "text-danger")}>{msg.text}</p>}
    </Panel>
  );
}

export function Backup({ order, children }: { order?: number; children?: React.ReactNode }) {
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
    <Panel label="Backup" order={order}>
      <PanelHeader title="Backup" note="Save an encrypted copy of your data, or bring one back." />
      <div className="mt-4 flex flex-wrap items-end gap-2">
        <Field label="Backup passphrase" wrapClassName="flex-1 basis-56" type="password" autoComplete="off" value={pass} onChange={(e) => setPass(e.target.value)} />
        <Button disabled={busy || pass.length < 8} onClick={() => void run("backup")()}>Back up…</Button>
        <Button variant="outline" disabled={busy || pass.length < 8} onClick={() => void run("restore")()}>Restore…</Button>
      </div>
      {res && <p role={res.ok ? "status" : "alert"} className={cn("mt-3 text-xs", res.ok ? "text-muted-foreground" : "text-danger")}>{res.text}</p>}
      {children && <div className="mt-4">{children}</div>}
    </Panel>
  );
}

/** What each separately updated part is called on screen (D67). */
export const LAYER: Record<string, string> = { web: "website", agent: "sync and calculations", runtime: "app" };

export function Updates({ u, act, note, order }: { u: NonNullable<AgentSnapshot["update"]>; act: (n: string) => Promise<Reply<unknown>>; note?: React.ReactNode; order?: number }) {
  const s = u.state;
  const c = u.components;
  const text = s.kind === "checking" ? "Checking for updates" : s.kind === "downloading" ? `Downloading ${s.percent}%` : s.kind === "ready" ? "Update ready: restart to install" : s.kind === "error" ? "Could not check for updates" : s.kind === "upToDate" ? "Up to date" : s.kind === "idle" ? (s.note ?? "") : "";
  return (
    <Panel label="Updates" order={order}>
      <PanelHeader title="Updates" />
      <p className="mt-2 text-3xl font-extrabold tracking-tight text-foreground"><span className="text-sm font-medium tracking-normal text-muted-foreground">Version </span><span className="num">{u.version}</span></p>
      {note}
      <div className="mt-4 flex flex-wrap items-center gap-2">
      {s.kind === "available" && <Chip tone="info">Version {s.version} is available</Chip>}
      {text && <Chip tone="info">{text}</Chip>}
      {c?.kind === "available" && <><Chip tone="info">Upgrade available: {(c as { plan: { component: string; version: string }[] }).plan.map((p) => `${LAYER[p.component] ?? p.component} ${p.version}`).join(", ")}</Chip><Button variant="outline" size="sm" onClick={() => void act("components-apply")}>Apply upgrade</Button></>}
      {c?.kind === "applying" && <Chip tone="info">{(c as { step: string }).step}</Chip>}
      {c?.kind === "applied" && ((c as { items: { component: string }[] }).items.some((i) => i.component === "agent")
        ? <Chip tone="ok">Upgrade installed. TallySync is restarting.</Chip>
        : <><Chip tone="ok">Upgrade installed</Chip><Button variant="outline" size="sm" onClick={() => window.location.reload()}>Reload to use it</Button></>)}
      {c?.kind === "error" && <Chip tone="warn">{(c as { message: string }).message}</Chip>}
      {s.kind === "available" && <Button variant="outline" size="sm" onClick={() => void act("update-download")}>Download update</Button>}
      {s.kind === "ready" && u.mode !== "manual" && <Button variant="outline" size="sm" onClick={() => void act("update-install")}>Restart and update</Button>}
      <Button variant="outline" size="sm" disabled={s.kind === "checking" || s.kind === "downloading"} onClick={() => void act("update-check")}>Check for updates</Button>
      </div>
    </Panel>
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
    <section aria-label="Activity">
      <h3 className="text-sm font-bold text-foreground">Activity</h3>
      <p className="mb-3 mt-1 text-xs text-muted-foreground">The last requests sent to Tally. Only reads. A slow or failed request shows here at once.</p>
      {rows === null ? null : rows.length === 0 ? <p className="rounded-2xl bg-surface px-4 py-3 text-sm text-muted-foreground">Nothing sent to Tally yet.</p> : (
        <WhiteTable dense wide label="Activity table" className="max-h-80">
          <WhiteTableHead><Th>Time</Th><Th>Request</Th><Th>Took</Th><Th>Reply</Th><Th>Result</Th></WhiteTableHead>
          <tbody>{rows.map((r, i) => (
            <tr key={`${r.at}-${i}`} className="border-t border-border first:border-0">
              <Td className="num whitespace-nowrap text-muted-foreground">{new Date(r.at).toLocaleTimeString("en-IN")}</Td>
              <Td>{r.id}{r.detail && <span className="text-muted-foreground"> ({r.detail})</span>}</Td>
              <Td className="num whitespace-nowrap">{r.ms < 1000 ? `${r.ms} ms` : `${(r.ms / 1000).toFixed(1)} s`}</Td>
              <Td className="num whitespace-nowrap">{kb(r.bytesIn)}</Td>
              <Td><Chip tone={(OUTCOME[r.outcome] ?? OUTCOME.error).tone}>{(OUTCOME[r.outcome] ?? OUTCOME.error).text}</Chip></Td>
            </tr>))}</tbody>
        </WhiteTable>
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
  const cls = "mx-4 mb-2 block rounded-2xl bg-warning px-4 py-2.5 text-center text-sm font-semibold text-warning hover:underline md:ml-3 md:mr-7 print:hidden";
  if (s.pinSet === false) return <Link href="/settings" className={cls}>Set a sign-in PIN so only you can open this website. Set it in Settings</Link>;
  return null;
}

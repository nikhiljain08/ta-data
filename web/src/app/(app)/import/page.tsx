"use client";

import { useEffect, useState } from "react";
import { ChooseView, ConfirmView, ErrorsView, ResultView, SendingView, type Preview as View, type Run, type Screen } from "@/components/import/import-views";
import { Button } from "@/components/ui/button";
import { useAgentState } from "@/components/agent-panel";
import { StateBlock } from "@/components/ui/state-block";
import { cn } from "@/lib/utils";

const STEPS = ["Choose file", "Check", "Confirm", "Send", "Result"] as const;
const AT: Record<Screen, number> = { choose: 0, off: 0, errors: 1, confirm: 2, send: 3, result: 4 };

/** The agent answers these itself: same origin, outside the app's `/w` base path. */
async function api<T>(path: string, body?: File | object): Promise<T> {
  const res = await fetch(`/api/import/${path}`, body === undefined ? { cache: "no-store" } : { method: "POST", body: body instanceof File ? body : JSON.stringify(body) });
  const out = (await res.json().catch(() => ({ error: "The agent did not answer. Is TallySync running?" }))) as T & { error?: string };
  if (!res.ok) throw new Error(out.error ?? "Something went wrong");
  return out;
}

export default function ImportPage() {
  const { data: agent } = useAgentState();
  // The agent refuses it too: what goes into Tally is decided at the computer (D83).
  if (agent?.remote === true) return <div className="p-6"><StateBlock kind="empty" title="Import works only on the computer" hint="Open TallySync on the computer where Tally runs to import from Excel." /></div>;
  return agent ? <Import /> : null;
}

function Import() {
  const [screen, setScreen] = useState<Screen>("choose");
  const [companies, setCompanies] = useState<string[]>([]);
  const [company, setCompany] = useState("");
  const [view, setView] = useState<View>();
  const [run, setRun] = useState<Run>();
  const [anyway, setAnyway] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [blocked, setBlocked] = useState("");

  const go = (s: Screen) => { setScreen(s); setError(""); document.getElementById("content")?.scrollTo(0, 0); };
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const start = () => act(async () => {
    const s = await api<{ tally: boolean; companies: string[]; running: boolean; blocked: string }>("status");
    setBlocked(s.blocked);
    if (s.running) return go("send");
    if (!s.tally) return go("off");
    setCompanies(s.companies);
    setCompany((c) => (s.companies.includes(c) ? c : (s.companies[0] ?? "")));
    go("choose");
  });
  useEffect(() => {
    const id = setTimeout(() => void start());
    return () => clearTimeout(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (screen !== "send") return;
    const tick = async () => {
      const r = await api<Run>("run");
      setRun(r);
      if (!r.running) go("result");
    };
    const id = setInterval(() => void tick().catch((e: Error) => setError(e.message)), 400);
    return () => clearInterval(id);
  }, [screen]);

  const check = (file: File) => act(async () => {
    if (file.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB");
    const v = await api<View>(`check?company=${encodeURIComponent(company)}&file=${encodeURIComponent(file.name)}`, file);
    setView(v);
    setAnyway([]);
    go(v.errors.length ? "errors" : "confirm");
  });
  const toggle = (key: string) => act(async () => {
    const next = anyway.includes(key) ? anyway.filter((k) => k !== key) : [...anyway, key];
    setView(await api<View>("plan", { id: view!.id, sendAnyway: next }));
    setAnyway(next);
  });
  const resolve = (key: string, inTally: boolean) => act(async () => {
    setRun(await api<Run>("resolve", { key, inTally }));
    if (screen === "confirm") setView(await api<View>("plan", { id: view!.id, sendAnyway: anyway }));
  });
  const send = (confirm: string) => act(async () => {
    setRun(await api<Run>("send", { id: view!.id, confirm, sendAnyway: anyway }));
    go("send");
  });
  const back = () => void start();

  return (
    <div className="mx-auto w-full max-w-4xl p-4 md:p-6">
      <ol className="mb-4 flex flex-wrap gap-1 text-xs print:hidden" aria-label="Steps">
        {STEPS.map((label, i) => <li key={label} aria-current={i === AT[screen] ? "step" : undefined} className={cn("rounded-full px-2.5 py-1 text-muted-foreground", i === AT[screen] && "bg-primary/10 font-medium text-primary")}>{label}</li>)}
      </ol>
      {error && <p role="alert" className="mb-4 rounded-xl bg-danger p-3 text-sm text-danger">{error}</p>}
      {screen === "choose" && <>{blocked && <p role="status" className="mb-4 rounded-xl bg-warning p-3 text-sm text-warning">{blocked}</p>}
        <ChooseView companies={companies} company={company} setCompany={setCompany} onFile={check} busy={busy || !company || !!blocked} /></>}
      {screen === "off" && <StateBlock kind="tally-off" hint="Open TallyPrime, load your company, and keep its HTTP server on port 9000." action={<Button onClick={back}>Try again</Button>} />}
      {screen === "errors" && view && <ErrorsView view={view} back={back} />}
      {screen === "confirm" && view && <ConfirmView view={view} anyway={anyway} toggle={toggle} resolve={resolve} back={back} send={send} busy={busy} />}
      {screen === "send" && run && <SendingView run={run} stop={() => void act(async () => setRun(await api<Run>("stop", {})))} />}
      {screen === "result" && run && <ResultView run={run} resolve={resolve} back={back} />}
    </div>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { agentCall, useAgentState, useAct, Pin, Companies, TallyOff, primary, card, WIZARD_KEY, PIN_SKIPPED_KEY } from "@/components/agent-panel";

const STEPS = ["Welcome", "Sign-in PIN", "Connect Tally", "Companies", "First sync", "Done"] as const;

// Guided first-run setup. The step is worked out from the agent's state, so a reload or a restart resumes where it stopped.
export function Welcome() {
  const router = useRouter();
  const { data: s, error, refetch } = useAgentState();
  const { act } = useAct();
  const [welcomed, setWelcomed] = useState(false);
  const [pinSkipped, setPinSkipped] = useState(false);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setWelcomed(sessionStorage.getItem("ts-welcomed") === "1");
    setPinSkipped(localStorage.getItem(PIN_SKIPPED_KEY) === "1");
    setReady(true);
  }, []);
  if (!ready) return null;
  if (!s) return <Shell step={0}>{error ? <p role="alert" className="text-sm text-red-600">{error.message}</p> : <p className="text-sm text-muted-foreground">Checking TallySync…</p>}</Shell>;

  const syncing = Object.entries(s.progress).filter(([, p]) => p.total > 0 && p.done < p.total);
  const finish = () => { localStorage.removeItem(WIZARD_KEY); router.replace("/"); };

  if (!welcomed) {
    return (
      <Shell step={0}>
        <h1 className="text-xl font-semibold text-foreground">Welcome to TallySync</h1>
        <p className="text-sm text-muted-foreground">TallySync reads your accounts from TallyPrime on this computer and keeps them up to date here. It only reads: it never changes anything in Tally. Setup takes about a minute.</p>
        <ol className="list-decimal space-y-1 pl-5 text-sm text-foreground">
          <li>Set a PIN that protects this website</li>
          <li>Connect to Tally</li>
          <li>Choose which companies to sync</li>
          <li>Watch the first sync</li>
        </ol>
        <button className={primary} onClick={() => { sessionStorage.setItem("ts-welcomed", "1"); setWelcomed(true); }}>Get started</button>
      </Shell>
    );
  }
  if (s.pinSet === false && !pinSkipped) {
    return (
      <Shell step={1}>
        <Pin pinSet={false} onSave={async (pin, current) => { const r = await agentCall<unknown>("set-pin", { pin, current }); void refetch(); return r.ok ? null : r.error; }} />
        <button className="text-xs text-muted-foreground underline" onClick={() => { localStorage.setItem(PIN_SKIPPED_KEY, "1"); setPinSkipped(true); }}>Skip for now (a reminder stays on every page)</button>
      </Shell>
    );
  }
  if (s.state === "tally-not-found") return <Shell step={2}><TallyOff onRetry={() => void act("retry")} /></Shell>;
  if (s.state === "choose-companies") return <Shell step={3}><Companies first all={s.companies} selected={[]} onSave={(g) => void act("choose-companies", { guids: g })} /></Shell>;
  if (s.state === "syncing" || syncing.length > 0) {
    return (
      <Shell step={4}>
        <section className={card} aria-label="First sync">
          <h2 className="text-sm font-semibold text-foreground">First sync is running</h2>
          <p className="text-xs text-muted-foreground">This can take several minutes for a large company. You can leave this page: setup is saved and syncing continues.</p>
          {syncing.length === 0 ? <p className="text-sm text-muted-foreground">Starting…</p> : syncing.map(([g, p]) => {
            const pct = Math.round((p.done / p.total) * 100);
            return (
              <div key={g} className="space-y-1">
                <div className="flex justify-between text-xs text-muted-foreground"><span>{s.companies.find((c) => c.guid === g)?.name ?? "Company"}</span><span>{pct}%</span></div>
                <div className="h-1.5 rounded bg-muted"><div className="h-1.5 rounded bg-primary" style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </section>
        <button className="text-xs text-muted-foreground underline" onClick={finish}>Open the dashboard while it syncs</button>
      </Shell>
    );
  }
  return (
    <Shell step={5}>
      <h1 className="text-xl font-semibold text-foreground">You&#8217;re all set</h1>
      <p className="text-sm text-muted-foreground">Your companies are synced and will keep updating on their own. Open TallySync from the tray icon any time.</p>
      <button className={primary} onClick={finish}>Open the dashboard</button>
    </Shell>
  );
}

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <div className="h-full overflow-auto bg-background">
      <div className="mx-auto max-w-xl space-y-6 px-4 py-10">
        <ol className="flex items-center gap-1 text-[11px]" aria-label="Setup steps">
          {STEPS.map((label, i) => (
            <li key={label} aria-current={i === step ? "step" : undefined} className={cn("flex flex-1 flex-col gap-1", i <= step ? "text-foreground" : "text-muted-foreground")}>
              <span className={cn("h-1 rounded", i <= step ? "bg-primary" : "bg-muted")} />
              <span className="flex items-center gap-1 truncate">{i < step && <Check className="h-3 w-3" />}{label}</span>
            </li>
          ))}
        </ol>
        <div className="space-y-4">{children}</div>
      </div>
    </div>
  );
}

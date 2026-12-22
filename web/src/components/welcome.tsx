"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { useDashboard } from "@/hooks/use-tally-data";
import { progressLabel, progressPercent, entityLabel } from "@/lib/agent-text";
import { countRows } from "@/lib/welcome-text";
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
  if (!s) return <Shell step={0}>{error ? <p role="alert" className="text-sm text-danger">{error.message}</p> : <p className="text-sm text-muted-foreground">Checking TallySync…</p>}</Shell>;

  const syncing = Object.entries(s.progress).filter(([, p]) => p.total > 0 && p.done < p.total);
  const finish = () => { localStorage.removeItem(WIZARD_KEY); router.replace("/"); };

  if (!welcomed) {
    return (
      <Shell step={0}>
        <h1 className="text-xl font-semibold text-foreground">Welcome to TallySync</h1>
        <p className="text-sm text-muted-foreground">TallySync reads your accounts from TallyPrime on this computer and keeps them up to date here. Syncing only reads. Tally changes only when you import from Excel and confirm. Setup takes about a minute.</p>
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
          <p className="text-xs text-muted-foreground">A small company takes a minute or two. A big one, with many years of vouchers, can take 15 minutes or more. You can leave this page: setup is saved and syncing continues.</p>
          <p className="rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">Tally is slow when it hands over a lot of data. This is normal. Please leave Tally open.</p>
          {syncing.length === 0 ? <p className="text-sm text-muted-foreground">Starting…</p> : syncing.map(([g, p]) => {
            const pct = progressPercent(p);
            return (
              <div key={g} className="space-y-1" aria-live="polite">
                <div className="flex justify-between gap-2 text-xs text-muted-foreground"><span className="font-medium text-foreground">{s.companies.find((c) => c.guid === g)?.name ?? "Company"}</span><span>{progressLabel(p)}</span></div>
                <div className="h-1.5 rounded bg-muted" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><div className="h-1.5 rounded bg-primary" style={{ width: `${pct}%` }} /></div>
              </div>
            );
          })}
        </section>
        <button className="text-xs text-muted-foreground underline" onClick={finish}>Open the dashboard while it syncs</button>
      </Shell>
    );
  }
  return <Shell step={5}><Done onFinish={finish} /></Shell>;
}

function Done({ onFinish }: { onFinish: () => void }) {
  const { data } = useDashboard();
  const rows = countRows((data as { entityCounts?: Record<string, number> } | undefined)?.entityCounts);
  return (
    <>
      <h1 className="text-xl font-semibold text-foreground">You&#8217;re all set</h1>
      <p className="text-sm text-muted-foreground">Your companies are synced and will keep updating on their own. Open TallySync from the tray icon any time.</p>
      {rows.length > 0 && (
        <section className={card} aria-label="What was synced">
          <h2 className="text-sm font-semibold text-foreground">What was synced</h2>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-3">
            {rows.map((r) => (
              <div key={r.key} className="flex justify-between gap-2 border-b border-border py-1"><dt className="capitalize text-muted-foreground">{entityLabel(r.key)}</dt><dd className="num font-medium text-foreground">{r.count.toLocaleString("en-IN")}</dd></div>
            ))}
          </dl>
        </section>
      )}
      <button className={primary} onClick={onFinish}>Open the dashboard</button>
    </>
  );
}

function Shell({ step, children }: { step: number; children: React.ReactNode }) {
  return (
    <main className="h-full overflow-auto bg-background">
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
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Asterisk } from "lucide-react";
import { useDashboard } from "@/hooks/use-tally-data";
import { entityLabel } from "@/lib/agent-text";
import { countRows } from "@/lib/welcome-text";
import { agentCall, useAgentState, useAct, Pin, Companies, StepList, TallyOff, WIZARD_KEY, PIN_SKIPPED_KEY } from "@/components/agent-panel";
import { overallPercent, ReadProgress, stillReading } from "@/components/agent/read-progress";
import { PulseRings } from "@/components/charts/pulse-rings";
import { Button } from "@/components/ui/button";
import { CountUpNumber } from "@/components/ui/count-up";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { StepPills } from "@/components/ui/step-pills";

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
  if (!s) return <Shell step={0}>{error ? <Notice tone="danger" role="alert">{error.message}</Notice> : <p className="text-sm text-muted-foreground">Checking TallySync…</p>}</Shell>;

  const syncing = stillReading(s.progress);
  const finish = () => { localStorage.removeItem(WIZARD_KEY); router.replace("/"); };

  if (!welcomed) {
    return (
      <Shell step={0} title="Welcome to TallySync">
        <Panel order={0} className="p-6">
          <p className="max-w-2xl text-sm leading-relaxed text-foreground">TallySync reads your accounts from TallyPrime on this computer and keeps them up to date here. Syncing only reads. Tally changes only when you import from Excel and confirm. Setup takes about a minute.</p>
          <div className="my-5"><StepList steps={["Set a PIN that protects this website", "Connect to Tally", "Choose which companies to sync", "Watch the first sync"]} /></div>
          <Button size="lg" onClick={() => { sessionStorage.setItem("ts-welcomed", "1"); setWelcomed(true); }}>Get started</Button>
        </Panel>
      </Shell>
    );
  }
  if (s.pinSet === false && !pinSkipped) {
    return (
      <Shell step={1}>
        <Pin pinSet={false} onSave={async (pin, current) => { const r = await agentCall<unknown>("set-pin", { pin, current }); void refetch(); return r.ok ? null : r.error; }} />
        <Button variant="ghost" className="h-auto min-h-10 whitespace-normal text-muted-foreground" onClick={() => { localStorage.setItem(PIN_SKIPPED_KEY, "1"); setPinSkipped(true); }}>Skip for now (a reminder stays on every page)</Button>
      </Shell>
    );
  }
  if (s.state === "tally-not-found") return <Shell step={2}><TallyOff onRetry={() => void act("retry")} /></Shell>;
  if (s.state === "choose-companies") return <Shell step={3}><Companies first all={s.companies} selected={[]} onSave={(g) => void act("choose-companies", { guids: g })} /></Shell>;
  if (s.state === "syncing" || syncing.length > 0) {
    return (
      <Shell step={4}>
        <Panel label="First sync" order={0} className="overflow-hidden p-6">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <div className="min-w-0 flex-1 basis-64">
              <h2 className="text-2xl font-extrabold tracking-tight text-foreground">First sync is running</h2>
              <p className="mt-2 max-w-lg text-sm text-muted-foreground">A small company takes a minute or two. A big one, with many years of vouchers, can take 15 minutes or more. You can leave this page: setup is saved and syncing continues.</p>
            </div>
            <PulseRings className="mx-auto sm:mr-4">
              {syncing.length === 0 ? <span className="text-sm font-bold">Starting…</span> : <><span className="num text-4xl font-extrabold leading-none tracking-tight">{overallPercent(s.progress)}%</span><span className="mt-1.5 text-xs font-medium">read so far</span></>}
            </PulseRings>
          </div>
          <Notice className="my-5">Tally is slow when it hands over a lot of data. This is normal. Please leave Tally open.</Notice>
          <ReadProgress running={syncing} companies={s.companies} />
        </Panel>
        <Button variant="outline" onClick={finish}>Open the dashboard while it syncs</Button>
      </Shell>
    );
  }
  return <Shell step={5} title="You’re all set"><Done onFinish={finish} /></Shell>;
}

function Done({ onFinish }: { onFinish: () => void }) {
  const { data } = useDashboard();
  const rows = countRows((data as { entityCounts?: Record<string, number> } | undefined)?.entityCounts);
  return (
    <>
      <p className="max-w-2xl text-sm text-muted-foreground">Your companies are synced and will keep updating on their own. Open TallySync from the tray icon any time.</p>
      {rows.length > 0 && (
        <Panel label="What was synced" order={0}>
          <PanelHeader title="What was synced" />
          <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {rows.map((r) => (
              <div key={r.key} className="flex flex-col-reverse justify-end gap-1 rounded-2xl bg-surface px-4 py-3"><dt className="text-xs text-muted-foreground first-letter:capitalize">{entityLabel(r.key)}</dt><dd className="text-2xl font-extrabold tracking-tight text-foreground"><CountUpNumber value={r.count} /></dd></div>
            ))}
          </dl>
        </Panel>
      )}
      <Button size="lg" onClick={onFinish}>Open the dashboard</Button>
    </>
  );
}

function Shell({ step, title = STEPS[step], children }: { step: number; title?: string; children: React.ReactNode }) {
  return (
    <main className="h-full overflow-auto bg-background">
      <div className="mx-auto grid min-h-full max-w-6xl content-start gap-6 px-4 py-6 lg:grid-cols-[260px_minmax(0,1fr)] lg:content-stretch lg:gap-10 lg:px-8 lg:py-8">
        <aside className="rounded-3xl bg-card p-5">
          <p className="mb-5 flex items-center gap-2 text-base font-extrabold tracking-tight text-foreground lg:mb-10"><Asterisk aria-hidden className="size-7" strokeWidth={2.6} />TallySync</p>
          <StepPills steps={STEPS} at={step} label="Setup steps" vertical />
        </aside>
        <div className="min-w-0 lg:py-4">
          <PageHeader kicker={`Step ${step + 1} of ${STEPS.length}`} title={title} />
          <div className="space-y-4">{children}</div>
        </div>
      </div>
    </main>
  );
}

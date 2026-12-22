import { Fragment, useEffect, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Download, FileSpreadsheet, ListChecks, Lock, Moon, Send, ShieldCheck, Sun, Upload } from "lucide-react";
import "@fontsource-variable/geist";
import "./app/globals.css";
import { cn } from "@/lib/utils";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface Item { group?: string; opening?: number; key: string; kind: "ledger" | "voucher"; status: "new" | "warn" | "skip"; reason: string; unknown: boolean; label: string; date: string; party: string; amount: number; lines: { ledger: string; paise: number; debit: boolean }[] }
interface View { id: string; company: string; file: string; debit: number; credit: number; errors: { cell: string; message: string }[]; canSend: number; ledgers: number; items: Item[] }
interface Run { running: boolean; total: number; done: number; counts: Record<string, number>; recent: { label: string; outcome: string }[]; problems: { key: string; label: string; row: string; outcome: string; reason: string; open: boolean }[] }
type Screen = "choose" | "off" | "errors" | "confirm" | "send" | "result";

const STEPS = [["Choose file", FileSpreadsheet], ["Check", ListChecks], ["Confirm", ShieldCheck], ["Send", Send], ["Result", ClipboardList]] as const;
const AT: Record<Screen, number> = { choose: 0, off: 0, errors: 1, confirm: 2, send: 3, result: 4 };
const TONE: Record<string, string> = { new: "bg-success-bg text-success", created: "bg-success-bg text-success", warn: "bg-warning-bg text-warning", skip: "bg-warning-bg text-warning", unknown: "bg-warning-bg text-warning", failed: "bg-danger-bg text-danger" };
const token = document.querySelector<HTMLMetaElement>('meta[name="token"]')!.content;

const rupees = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: string) => (d ? new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6))).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

async function api<T>(path: string, body?: File | object): Promise<T> {
  const res = await fetch(path, body === undefined ? undefined : { method: "POST", headers: { "x-token": token }, body: body instanceof File ? body : JSON.stringify(body) });
  const out = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(out.error ?? "Something went wrong");
  return out;
}

const Head = ({ title, sub, actions }: { title: string; sub: string; actions?: ReactNode }) => (
  <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
    <div><h1 className="text-xl font-semibold tracking-tight">{title}</h1><p className="mt-0.5 text-sm text-muted-foreground">{sub}</p></div>
    <div className="flex flex-wrap gap-2">{actions}</div>
  </header>
);
const Kpi = ({ label, value, className }: { label: string; value: ReactNode; className?: string }) => (
  <div className="rounded-xl border bg-card p-4">
    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
    <p className={cn("mt-2 text-2xl font-semibold leading-none tracking-tight tabular-nums", className)}>{value}</p>
  </div>
);
const Download_ = ({ href, children, main }: { href: string; children: ReactNode; main?: boolean }) => (
  <a href={href} download className={buttonVariants({ variant: main ? "default" : "outline", size: "lg" })}><Download />{children}</a>
);
const Grid = ({ head, rows }: { head: string[]; rows: ReactNode[][] }) => (
  <div className="overflow-hidden rounded-xl border bg-card"><Table>
    <TableHeader><TableRow>{head.map((h) => <TableHead key={h} className="px-4">{h}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map((r, n) => <TableRow key={n}>{r.map((c, i) => <TableCell key={i} className="px-4 py-3 whitespace-normal">{c}</TableCell>)}</TableRow>)}</TableBody>
  </Table></div>
);

function Choose({ companies, company, setCompany, onFile, busy }: { companies: string[]; company: string; setCompany(c: string): void; onFile(f: File): void; busy: boolean }) {
  return <>
    <Head title="Import from Excel" sub="Nothing goes to Tally until you check it and confirm." />
    <Card><CardContent className="space-y-4">
      <div className="space-y-1.5"><Label htmlFor="co">Company</Label><div>
        <NativeSelect id="co" className="w-72 max-w-full" value={company} onChange={(e) => setCompany(e.target.value)}>{companies.map((c) => <NativeSelectOption key={c} value={c}>{c}</NativeSelectOption>)}</NativeSelect></div></div>
      <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-10 text-center"
        onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && !busy) onFile(f); }}>
        <span className="rounded-full bg-primary/10 p-3 text-primary"><Upload className="size-5" /></span>
        <p className="font-medium">Drop your Excel file here</p>
        <label className={cn(buttonVariants({ size: "lg" }), "cursor-pointer focus-within:ring-3 focus-within:ring-ring/50", busy && "pointer-events-none opacity-50")}>
          {busy ? "Checking…" : "Choose file"}
          <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
        </label>
        <p className="text-xs text-muted-foreground">.xlsx, up to 5 MB</p>
      </div>
    </CardContent></Card>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      {[["Download sample", "Filled example. Try it on a test company.", "Get sample", "api/sample"], ["Download blank template", "Headings only. Fill your own data.", "Get blank template", "api/template"]].map(([t, d, b, href]) => (
        <Card key={t}><CardHeader><CardTitle>{t}</CardTitle><CardDescription>{d}</CardDescription></CardHeader><CardContent><Download_ href={href!}>{b}</Download_></CardContent></Card>
      ))}
    </div>
  </>;
}

const Errors = ({ view, back }: { view: View; back(): void }) => <>
  <Head title={`Fix ${plural(view.errors.length, "problem")} in ${view.file}`} sub="Nothing was sent. Correct these cells, save, and choose the file again."
    actions={<><Download_ href="api/problems.xlsx">Problem list</Download_><Button size="lg" onClick={back}>Choose file again</Button></>} />
  <Grid head={["Cell", "Problem"]} rows={view.errors.map((e) => [<Badge className={TONE.failed}>{e.cell}</Badge>, e.message])} />
</>;

function Confirm({ view, anyway, toggle, resolve, back, send, busy }: { view: View; anyway: string[]; toggle(k: string): void; resolve(k: string, inTally: boolean): void; back(): void; send(name: string): void; busy: boolean }) {
  const [open, setOpen] = useState("");
  const [tab, setTab] = useState("all");
  const [name, setName] = useState("");
  const vouchers = view.items.filter((i) => i.kind === "voucher");
  const count = (s: string) => vouchers.filter((v) => s === "all" || v.status === s).length;
  const newLedgers = view.items.filter((i) => i.kind === "ledger" && i.status !== "skip");
  const skippedLedgers = view.items.filter((i) => i.kind === "ledger" && i.status === "skip");
  const rows = vouchers.filter((v) => tab === "all" || v.status === tab);
  const note = (i: Item) => <>
    <Badge className={TONE[i.status]}>{i.reason || "New"}</Badge>
    {i.unknown && <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">Is it in Tally?<Button variant="outline" size="xs" onClick={() => resolve(i.key, true)}>Yes</Button><Button variant="outline" size="xs" onClick={() => resolve(i.key, false)}>No</Button></div>}
    {!i.unknown && i.kind === "voucher" && (i.status === "skip" || anyway.includes(i.key)) && <Label className="mt-1.5 text-xs font-normal"><Checkbox checked={anyway.includes(i.key)} onCheckedChange={() => toggle(i.key)} />Send anyway</Label>}
  </>;
  return <>
    <Head title="Check before sending" sub={`${view.file}. Select a voucher to see its entry.`} />
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      <Kpi label="Total debit" value={`₹${rupees(view.debit)}`} /><Kpi label="Total credit" value={`₹${rupees(view.credit)}`} />
      <div className="flex items-center gap-2 rounded-xl border bg-success-bg p-4 font-medium text-success"><CheckCircle2 className="size-5" />Debit and credit match</div>
    </div>
    <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="mb-3"><TabsList>
      <TabsTrigger value="all">All {count("all")}</TabsTrigger><TabsTrigger value="new">New {count("new")}</TabsTrigger><TabsTrigger value="warn">Please look {count("warn")}</TabsTrigger><TabsTrigger value="skip">Skipped {count("skip")}</TabsTrigger>
    </TabsList></Tabs>
    <div className="overflow-hidden rounded-xl border bg-card"><Table>
      <TableHeader><TableRow><TableHead className="px-4">Voucher</TableHead><TableHead>Date</TableHead><TableHead>Party</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="px-4">Status</TableHead></TableRow></TableHeader>
      <TableBody>{rows.map((v) => <Fragment key={v.key}>
        <TableRow>
          <TableCell className="px-4 py-3"><button type="button" className="flex items-center gap-1.5 font-medium" aria-expanded={open === v.key} onClick={() => setOpen(open === v.key ? "" : v.key)}>{open === v.key ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}{v.label}</button></TableCell>
          <TableCell>{day(v.date)}</TableCell><TableCell>{v.party}</TableCell><TableCell className="text-right tabular-nums">₹{rupees(v.amount)}</TableCell>
          <TableCell className="px-4">{note(v)}</TableCell>
        </TableRow>
        {open === v.key && <TableRow className="bg-muted/50"><TableCell colSpan={5} className="px-10 py-2">{v.lines.map((l, n) => <div key={n} className="flex justify-between gap-4 py-0.5 tabular-nums"><span>{l.ledger}</span><span>{rupees(l.paise)} {l.debit ? "Dr" : "Cr"}</span></div>)}</TableCell></TableRow>}
      </Fragment>)}</TableBody>
    </Table></div>
    <p className="my-3 text-sm text-muted-foreground">Also creating {plural(view.ledgers, "ledger")}.</p>
    {newLedgers.length > 0 && <div className="mb-4"><Grid head={["New ledger", "Group", "Opening balance"]} rows={newLedgers.map((l) => [l.label, l.group, l.opening ? `${rupees(Math.abs(l.opening))} ${l.opening < 0 ? "Dr" : "Cr"}` : "0.00"])} /></div>}
    {skippedLedgers.length > 0 && <div className="mb-4"><Grid head={["Skipped ledger", "Why"]} rows={skippedLedgers.map((l) => [l.label, note(l)])} /></div>}
    <Card><CardContent className="space-y-3">
      <Alert className="bg-warning-bg text-warning"><AlertTriangle /><AlertTitle>Back up this Tally company first</AlertTitle><AlertDescription>This tool cannot change or delete entries.</AlertDescription></Alert>
      <Label htmlFor="name">Type “{view.company}” to confirm</Label>
      <Input id="name" className="h-9 max-w-sm" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="flex justify-end gap-2"><Button variant="outline" size="lg" onClick={back}>Back</Button>
        <Button size="lg" disabled={busy || name !== view.company || view.canSend === 0} onClick={() => send(name)}><Send />Send {plural(view.canSend, "entry", "entries")}</Button></div>
    </CardContent></Card>
  </>;
}

const Sending = ({ run, stop }: { run: Run; stop(): void }) => <>
  <Head title="Sending to Tally" sub="Keep TallyPrime open." actions={<Button variant="outline" size="lg" onClick={stop}>Stop after this entry</Button>} />
  <Card className="mb-4"><CardContent className="space-y-2"><p className="text-sm font-medium tabular-nums">{run.done} of {run.total} done</p><Progress value={run.total ? (run.done / run.total) * 100 : 0} aria-label="Sending progress" /></CardContent></Card>
  <Grid head={["Entry", "Status"]} rows={run.recent.map((r) => [r.label, <Badge className={TONE[r.outcome]} variant="secondary">{r.outcome}</Badge>])} />
</>;

function Result({ run, resolve, back }: { run: Run; resolve(k: string, inTally: boolean): void; back(): void }) {
  const n = (k: string) => run.counts[k] ?? 0;
  const open = run.problems.filter((p) => p.open);
  const listed = run.problems.filter((p) => !p.open);
  return <>
    <Head title={open.length ? "Stopped: one entry needs your check" : run.problems.length ? "Done, with problems" : "All done"} sub={`${n("created")} created. ${n("not-sent")} not sent. ${n("skipped")} skipped.`}
      actions={<><Button variant="outline" size="lg" onClick={back}>Import another file</Button><Download_ href="api/result.xlsx" main>Result Excel</Download_></>} />
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><Kpi label="Created" value={n("created")} className="text-success" /><Kpi label="Not sent" value={n("not-sent")} /><Kpi label="Failed" value={n("failed")} className="text-danger" /><Kpi label="Unknown" value={n("unknown")} className="text-warning" /></div>
    {open.map((p) => <Alert key={p.key} className="mb-4 bg-warning-bg text-warning"><AlertTriangle /><AlertTitle>Did {p.label} ({p.row}) reach Tally?</AlertTitle>
      <AlertDescription><p>Tally did not reply. Open the Day Book and look, then answer.</p><div className="mt-2 flex flex-wrap gap-2 text-foreground"><Button variant="outline" onClick={() => resolve(p.key, true)}>Yes, it is there</Button><Button variant="outline" onClick={() => resolve(p.key, false)}>No, it is not</Button></div></AlertDescription></Alert>)}
    {listed.length > 0 && <Grid head={["Entry", "Excel row", "Why"]} rows={listed.map((p) => [p.label, p.row, p.reason])} />}
  </>;
}

function App() {
  const [screen, setScreen] = useState<Screen>("choose");
  const [companies, setCompanies] = useState<string[]>([]);
  const [company, setCompany] = useState("");
  const [view, setView] = useState<View>();
  const [run, setRun] = useState<Run>();
  const [anyway, setAnyway] = useState<string[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const go = (s: Screen) => { setScreen(s); setError(""); scrollTo(0, 0); };
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const start = () => act(async () => {
    const s = await api<{ tally: boolean; companies: string[]; running: boolean }>("api/status");
    if (s.running) return go("send");
    if (!s.tally) return go("off");
    setCompanies(s.companies);
    setCompany((c) => (s.companies.includes(c) ? c : (s.companies[0] ?? "")));
    go("choose");
  });
  useEffect(() => void start(), []);
  useEffect(() => {
    if (screen !== "send") return;
    const tick = async () => {
      const r = await api<Run>("api/run");
      setRun(r);
      if (!r.running) go("result");
    };
    const id = setInterval(() => void tick().catch((e: Error) => setError(e.message)), 400);
    return () => clearInterval(id);
  }, [screen]);

  const check = (file: File) => act(async () => {
    if (file.size > 5 * 1024 * 1024) throw new Error("The file is larger than 5 MB");
    const v = await api<View>(`api/check?company=${encodeURIComponent(company)}&file=${encodeURIComponent(file.name)}`, file);
    setView(v);
    setAnyway([]);
    go(v.errors.length ? "errors" : "confirm");
  });
  const toggle = (key: string) => act(async () => {
    const next = anyway.includes(key) ? anyway.filter((k) => k !== key) : [...anyway, key];
    setView(await api<View>("api/plan", { id: view!.id, sendAnyway: next }));
    setAnyway(next);
  });
  const resolve = (key: string, inTally: boolean) => act(async () => {
    setRun(await api<Run>("api/resolve", { key, inTally }));
    if (screen === "confirm") setView(await api<View>("api/plan", { id: view!.id, sendAnyway: anyway }));
  });
  const send = (confirm: string) => act(async () => {
    setRun(await api<Run>("api/send", { id: view!.id, confirm, sendAnyway: anyway }));
    go("send");
  });
  const back = () => void start();
  const connected = screen !== "off";
  const shown = view?.company && screen !== "choose" ? view.company : company;

  return <div className="min-h-screen md:grid md:grid-cols-[240px_minmax(0,1fr)]">
    <aside className="border-b bg-sidebar md:border-r md:border-b-0">
      <div className="flex items-center gap-2 border-b px-4 py-3"><span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">{(shown || "Tally").slice(0, 2).toUpperCase()}</span><span className="truncate text-sm font-medium">{shown || "No company"}</span></div>
      <p className="hidden px-4 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground md:block">Excel import</p>
      <ol className="flex gap-1 p-2 md:block">{STEPS.map(([label, Icon], i) => <li key={label} aria-current={i === AT[screen] ? "step" : undefined} className={cn("mb-0.5 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground", i === AT[screen] && "bg-primary/10 font-medium text-primary")}>
        {i < AT[screen] ? <CheckCircle2 className="size-4 text-success" /> : <Icon className="size-4" />}<span className={cn(i !== AT[screen] && "max-md:sr-only")}>{label}</span></li>)}</ol>
    </aside>
    <div className="min-w-0">
      <div className="flex h-12 items-center gap-2 border-b px-4 text-sm"><span className="hidden text-muted-foreground sm:inline">Excel import</span><ChevronRight className="hidden size-3 text-muted-foreground sm:block" /><span className="font-medium">{STEPS[AT[screen]]![0]}</span><div className="flex-1" />
        <Badge variant="outline" className="gap-1.5"><span className={cn("size-1.5 rounded-full", connected ? "bg-success" : "bg-danger")} />{connected ? "Tally connected" : "Tally not reachable"}</Badge>
        <Badge variant="outline" className="hidden lg:inline-flex"><Lock />Writes only after you confirm</Badge>
        <Button size="icon" variant="ghost" aria-label="Switch between light and dark" onClick={() => document.documentElement.classList.toggle("dark")}><Sun className="dark:hidden" /><Moon className="hidden dark:block" /></Button></div>
      <main className="mx-auto max-w-4xl p-4 md:p-6">
        {error && <Alert role="alert" className="mb-4 bg-danger-bg text-danger"><AlertTriangle /><AlertTitle>{error}</AlertTitle></Alert>}
        {screen === "choose" && <Choose companies={companies} company={company} setCompany={setCompany} onFile={check} busy={busy || !company} />}
        {screen === "off" && <><Head title="Import from Excel" sub="The importer cannot reach TallyPrime on this computer." />
          <Alert className="mb-4 bg-danger-bg text-danger"><AlertTriangle /><AlertTitle>Tally is not open</AlertTitle><AlertDescription>Open TallyPrime and load your company. Keep its HTTP server on port 9000.</AlertDescription></Alert>
          <Button size="lg" onClick={back}>Try again</Button></>}
        {screen === "errors" && view && <Errors view={view} back={back} />}
        {screen === "confirm" && view && <Confirm view={view} anyway={anyway} toggle={toggle} resolve={resolve} back={back} send={send} busy={busy} />}
        {screen === "send" && run && <Sending run={run} stop={() => void act(async () => setRun(await api<Run>("api/stop", {})))} />}
        {screen === "result" && run && <Result run={run} resolve={resolve} back={back} />}
      </main>
    </div>
  </div>;
}
createRoot(document.getElementById("root")!).render(<App />);

"use client";

import { Fragment, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, Download, Send, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/lib/utils";

export interface Item { group?: string; opening?: number; key: string; kind: "ledger" | "voucher"; status: "new" | "warn" | "skip"; reason: string; unknown: boolean; label: string; date: string; party: string; amount: number; lines: { ledger: string; paise: number; debit: boolean }[] }
export interface Preview { id: string; company: string; file: string; debit: number; credit: number; errors: { cell: string; message: string }[]; canSend: number; ledgers: number; items: Item[] }
export interface Run { running: boolean; total: number; done: number; counts: Record<string, number>; recent: { label: string; outcome: string }[]; problems: { key: string; label: string; row: string; outcome: string; reason: string; open: boolean }[] }
export type Screen = "choose" | "off" | "errors" | "confirm" | "send" | "result";

const TONE: Record<string, string> = { new: "bg-success text-success", created: "bg-success text-success", warn: "bg-warning text-warning", skip: "bg-warning text-warning", unknown: "bg-warning text-warning", failed: "bg-danger text-danger" };
const rupees = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: string) => (d ? new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6))).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const Box = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn("rounded-xl border border-border bg-card p-4", className)}>{children}</div>;
const Card = Box;
const CardContent = ({ className, children }: { className?: string; children: ReactNode }) => <div className={className}>{children}</div>;
const CardHeader = ({ children }: { children: ReactNode }) => <div className="mb-3">{children}</div>;
const CardTitle = ({ children }: { children: ReactNode }) => <h2 className="text-sm font-medium">{children}</h2>;
const CardDescription = ({ children }: { children: ReactNode }) => <p className="text-xs text-muted-foreground">{children}</p>;
const Badge = ({ className, children }: { className?: string; variant?: string; children: ReactNode }) => <span className={cn("inline-block rounded-full px-2 py-0.5 text-xs", className)}>{children}</span>;
const Alert = ({ className, children }: { className?: string; children: ReactNode }) => <div className={cn("flex flex-wrap items-start gap-2 rounded-xl border border-border p-3 text-sm [&>svg]:mt-0.5 [&>svg]:size-4", className)}>{children}</div>;
const AlertTitle = ({ children }: { children: ReactNode }) => <p className="font-medium">{children}</p>;
const AlertDescription = ({ children }: { children: ReactNode }) => <div className="basis-full">{children}</div>;
const Table = ({ children }: { children: ReactNode }) => <div className="overflow-x-auto"><table className="w-full text-sm">{children}</table></div>;
const TableHeader = ({ children }: { children: ReactNode }) => <thead className="text-left text-xs text-muted-foreground">{children}</thead>;
const TableBody = ({ children }: { children: ReactNode }) => <tbody>{children}</tbody>;
const TableRow = ({ className, children }: { className?: string; children: ReactNode }) => <tr className={cn("border-b border-border last:border-0", className)}>{children}</tr>;
const TableHead = ({ className, children }: { className?: string; children: ReactNode }) => <th scope="col" className={cn("px-2 py-2 font-medium", className)}>{children}</th>;
const TableCell = ({ className, colSpan, children }: { className?: string; colSpan?: number; children: ReactNode }) => <td colSpan={colSpan} className={cn("px-2 py-3 align-top", className)}>{children}</td>;

const Head = ({ title, sub, actions }: { title: string; sub: string; actions?: ReactNode }) => <PageHeader title={title} subtitle={sub} actions={actions} />;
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

export function ChooseView({ companies, company, setCompany, onFile, busy }: { companies: string[]; company: string; setCompany(c: string): void; onFile(f: File): void; busy: boolean }) {
  return <>
    <Head title="Import from Excel" sub="Nothing goes to Tally until you check it and confirm." />
    <Card><CardContent className="space-y-4">
      <div className="space-y-1.5"><Label htmlFor="co">Company</Label><div>
        <select id="co" className="h-9 w-72 max-w-full rounded-md border border-border bg-background px-2 text-sm" value={company} onChange={(e) => setCompany(e.target.value)}>{companies.map((c) => <option key={c} value={c}>{c}</option>)}</select></div></div>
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
      {[["Download sample", "Filled example. Try it on a test company.", "Get sample", "/api/import/sample"], ["Download blank template", "Headings only. Fill your own data.", "Get blank template", "/api/import/template"]].map(([t, d, b, href]) => (
        <Card key={t}><CardHeader><CardTitle>{t}</CardTitle><CardDescription>{d}</CardDescription></CardHeader><CardContent><Download_ href={href!}>{b}</Download_></CardContent></Card>
      ))}
    </div>
  </>;
}

export const ErrorsView = ({ view, back }: { view: Preview; back(): void }) => <>
  <Head title={`Fix ${plural(view.errors.length, "problem")} in ${view.file}`} sub="Nothing was sent. Correct these cells, save, and choose the file again."
    actions={<><Download_ href="/api/import/problems.xlsx">Problem list</Download_><Button size="lg" onClick={back}>Choose file again</Button></>} />
  <Grid head={["Cell", "Problem"]} rows={view.errors.map((e) => [<Badge key="c" className={TONE.failed}>{e.cell}</Badge>, e.message])} />
</>;

export function ConfirmView({ view, anyway, toggle, resolve, back, send, busy }: { view: Preview; anyway: string[]; toggle(k: string): void; resolve(k: string, inTally: boolean): void; back(): void; send(name: string): void; busy: boolean }) {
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
    {!i.unknown && i.kind === "voucher" && (i.status === "skip" || anyway.includes(i.key)) && <Label className="mt-1.5 text-xs font-normal"><input type="checkbox" className="size-4 accent-primary" checked={anyway.includes(i.key)} onChange={() => toggle(i.key)} />Send anyway</Label>}
  </>;
  return <>
    <Head title="Check before sending" sub={`${view.file}. Select a voucher to see its entry.`} />
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      <Kpi label="Total debit" value={`₹${rupees(view.debit)}`} /><Kpi label="Total credit" value={`₹${rupees(view.credit)}`} />
      <div className="flex items-center gap-2 rounded-xl border bg-success p-4 font-medium text-success"><CheckCircle2 className="size-5" />Debit and credit match</div>
    </div>
    <div className="mb-3 flex flex-wrap gap-1" role="group" aria-label="Show">
      {([["all", "All"], ["new", "New"], ["warn", "Please look"], ["skip", "Skipped"]] as const).map(([id, label]) => <Button key={id} size="sm" variant={tab === id ? "secondary" : "ghost"} aria-pressed={tab === id} onClick={() => setTab(id)}>{label} {count(id)}</Button>)}
    </div>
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
      <Alert className="bg-warning text-warning"><AlertTriangle /><AlertTitle>Back up this Tally company first</AlertTitle><AlertDescription>This tool cannot change or delete entries.</AlertDescription></Alert>
      <Label htmlFor="name">Type “{view.company}” to confirm</Label>
      <Input id="name" className="h-9 max-w-sm" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="flex justify-end gap-2"><Button variant="outline" size="lg" onClick={back}>Back</Button>
        <Button size="lg" disabled={busy || name !== view.company || view.canSend === 0} onClick={() => send(name)}><Send />Send {plural(view.canSend, "entry", "entries")}</Button></div>
    </CardContent></Card>
  </>;
}

export const SendingView = ({ run, stop }: { run: Run; stop(): void }) => <>
  <Head title="Sending to Tally" sub="Keep TallyPrime open." actions={<Button variant="outline" size="lg" onClick={stop}>Stop after this entry</Button>} />
  <Card className="mb-4"><CardContent className="space-y-2"><p className="text-sm font-medium tabular-nums">{run.done} of {run.total} done</p><progress className="h-2 w-full accent-primary" max={run.total || 1} value={run.done} aria-label="Sending progress" /></CardContent></Card>
  <Grid head={["Entry", "Status"]} rows={run.recent.map((r) => [r.label, <Badge key="o" className={TONE[r.outcome]}>{r.outcome}</Badge>])} />
</>;

export function ResultView({ run, resolve, back }: { run: Run; resolve(k: string, inTally: boolean): void; back(): void }) {
  const n = (k: string) => run.counts[k] ?? 0;
  const open = run.problems.filter((p) => p.open);
  const listed = run.problems.filter((p) => !p.open);
  return <>
    <Head title={open.length ? "Stopped: one entry needs your check" : run.problems.length ? "Done, with problems" : "All done"} sub={`${n("created")} created. ${n("not-sent")} not sent. ${n("skipped")} skipped.`}
      actions={<><Button variant="outline" size="lg" onClick={back}>Import another file</Button><Download_ href="/api/import/result.xlsx" main>Result Excel</Download_></>} />
    <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><Kpi label="Created" value={n("created")} className="text-success" /><Kpi label="Not sent" value={n("not-sent")} /><Kpi label="Failed" value={n("failed")} className="text-danger" /><Kpi label="Unknown" value={n("unknown")} className="text-warning" /></div>
    {open.map((p) => <Alert key={p.key} className="mb-4 bg-warning text-warning"><AlertTriangle /><AlertTitle>Did {p.label} ({p.row}) reach Tally?</AlertTitle>
      <AlertDescription><p>Tally did not reply. Open the Day Book and look, then answer.</p><div className="mt-2 flex flex-wrap gap-2 text-foreground"><Button variant="outline" onClick={() => resolve(p.key, true)}>Yes, it is there</Button><Button variant="outline" onClick={() => resolve(p.key, false)}>No, it is not</Button></div></AlertDescription></Alert>)}
    {listed.length > 0 && <Grid head={["Entry", "Excel row", "Why"]} rows={listed.map((p) => [p.label, p.row, p.reason])} />}
  </>;
}


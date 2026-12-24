"use client";

import { Fragment, createContext, useContext, useState, type ReactNode } from "react";
import { AlertTriangle, CheckCircle2, ChevronRight, Download, Send, Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { KpiCard } from "@/components/ui/kpi-card";
import { Label } from "@/components/ui/label";
import { Notice } from "@/components/ui/notice";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { Pill, type PillTone } from "@/components/ui/pill";
import { Segmented } from "@/components/ui/segmented";
import { SelectPill } from "@/components/ui/select-pill";
import { Td, Th, WhiteTable, WhiteTableHead } from "@/components/ui/white-table";
import { cn } from "@/lib/utils";

export interface Item { group?: string; opening?: number; key: string; kind: "ledger" | "voucher"; status: "new" | "warn" | "skip"; reason: string; unknown: boolean; label: string; date: string; party: string; amount: number; lines: { ledger: string; paise: number; debit: boolean }[] }
export interface Preview { id: string; company: string; file: string; debit: number; credit: number; errors: { cell: string; message: string }[]; canSend: number; ledgers: number; items: Item[] }
export interface Run { running: boolean; total: number; done: number; counts: Record<string, number>; recent: { label: string; outcome: string }[]; problems: { key: string; label: string; row: string; outcome: string; reason: string; open: boolean }[] }
export type Screen = "choose" | "off" | "errors" | "confirm" | "send" | "result";

const TONE: Record<string, PillTone> = { new: "success", created: "success", warn: "warning", skip: "warning", unknown: "warning", failed: "danger" };
const rupees = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: string) => (d ? new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6))).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "");
const plural = (n: number, one: string, many = one + "s") => `${n} ${n === 1 ? one : many}`;

const Badge = ({ tone, children }: { tone?: PillTone; children: ReactNode }) => <Pill tone={tone ?? "quiet"} className="whitespace-normal">{children}</Pill>;
const Row = ({ className, children }: { className?: string; children: ReactNode }) => <tr className={cn("border-t border-border first:border-0", className)}>{children}</tr>;
/** Steps and messages the page shows under every screen's title. */
export const UnderTitle = createContext<ReactNode>(null);
export const Head = ({ kicker = "Import from Excel", title, sub, actions }: { kicker?: string; title: string; sub?: string; actions?: ReactNode }) => <><PageHeader kicker={kicker} title={title} subtitle={sub} actions={actions} />{useContext(UnderTitle)}</>;
const DownloadLink = ({ href, children, main }: { href: string; children: ReactNode; main?: boolean }) => (
  <a href={href} download className={buttonVariants({ variant: main ? "default" : "outline" })}><Download aria-hidden />{children}</a>
);
/** A panel with a white table in it. */
const Grid = ({ title, head, rows, order }: { title: string; head: string[]; rows: ReactNode[][]; order?: number }) => (
  <Panel order={order}>
    <PanelHeader title={title} />
    <WhiteTable label={`${title} table`} className="mt-3">
      <WhiteTableHead>{head.map((h) => <Th key={h}>{h}</Th>)}</WhiteTableHead>
      <tbody>{rows.map((r, n) => <Row key={n}>{r.map((c, i) => <Td key={i}>{c}</Td>)}</Row>)}</tbody>
    </WhiteTable>
  </Panel>
);

const DOWNLOADS = [["Download sample", "Filled example. Try it on a test company.", "Get sample", "/api/import/sample"], ["Download blank template", "Headings only. Fill your own data.", "Get blank template", "/api/import/template"]] as const;

export function ChooseView({ companies, company, setCompany, onFile, busy }: { companies: string[]; company: string; setCompany(c: string): void; onFile(f: File): void; busy: boolean }) {
  return <>
    <Head kicker="Company books" title="Import from Excel" sub="Nothing goes to Tally until you check it and confirm." />
    <div className="grid gap-4 lg:grid-cols-3">
      <Panel order={0} label="Choose a company and a file" className="flex flex-col gap-4 lg:col-span-2">
        <div className="grid gap-1.5">
          <Label htmlFor="co" className="text-xs text-muted-foreground">Company</Label>
          <SelectPill id="co" className="w-80 max-w-full" value={company} onChange={(e) => setCompany(e.target.value)}>{companies.map((c) => <option key={c} value={c}>{c}</option>)}</SelectPill>
        </div>
        <div className="flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-input bg-surface px-6 py-14 text-center"
          onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f && !busy) onFile(f); }}>
          <span aria-hidden className="flex size-14 items-center justify-center rounded-full bg-iris-light text-iris-foreground"><Upload className="size-6" /></span>
          <p className="text-xl font-extrabold tracking-tight">Drop your Excel file here</p>
          <label className={cn(buttonVariants({ size: "lg" }), "cursor-pointer focus-within:ring-3 focus-within:ring-ring/50", busy && "pointer-events-none bg-muted text-muted-foreground")}>
            {busy ? "Checking…" : "Choose file"}
            <input type="file" accept=".xlsx" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFile(f); }} />
          </label>
          <p className="text-xs text-muted-foreground">.xlsx, up to 5 MB</p>
        </div>
      </Panel>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
        {DOWNLOADS.map(([t, d, b, href], i) => (
          <Panel key={t} order={i + 1} className="flex flex-col items-start justify-between gap-6"><PanelHeader title={t} note={d} /><DownloadLink href={href}>{b}</DownloadLink></Panel>
        ))}
      </div>
    </div>
  </>;
}

export const ErrorsView = ({ view, back }: { view: Preview; back(): void }) => <>
  <Head title={`Fix ${plural(view.errors.length, "problem")} in ${view.file}`} sub="Nothing was sent. Correct these cells, save, and choose the file again."
    actions={<><DownloadLink href="/api/import/problems.xlsx">Problem list</DownloadLink><Button onClick={back}>Choose file again</Button></>} />
  <Grid order={0} title="Cells to correct" head={["Cell", "Problem"]} rows={view.errors.map((e) => [<Badge key="c" tone="danger">{e.cell}</Badge>, e.message])} />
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
    <Badge tone={TONE[i.status]}>{i.reason || "New"}</Badge>
    {i.unknown && <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs">Is it in Tally?<Button variant="outline" size="sm" onClick={() => resolve(i.key, true)}>Yes</Button><Button variant="outline" size="sm" onClick={() => resolve(i.key, false)}>No</Button></div>}
    {!i.unknown && i.kind === "voucher" && (i.status === "skip" || anyway.includes(i.key)) && <Label className="mt-1.5 min-h-9 text-xs font-semibold"><input type="checkbox" className="size-[18px] accent-[var(--iris)] dark:[color-scheme:dark]" checked={anyway.includes(i.key)} onChange={() => toggle(i.key)} />Send anyway</Label>}
  </>;
  return <>
    <Head title="Check before sending" sub={`${view.file}. Select a voucher to see its entry.`} />
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-3">
        <KpiCard label="Total debit" value={<span className="num">₹{rupees(view.debit)}</span>} /><KpiCard label="Total credit" value={<span className="num">₹{rupees(view.credit)}</span>} />
        <div className="flex items-center gap-3 rounded-3xl bg-success p-5 text-lg font-bold tracking-tight text-success"><CheckCircle2 aria-hidden className="size-6 shrink-0" />Debit and credit match</div>
      </div>
      <Panel order={1}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <PanelHeader title="Vouchers" />
          <Segmented label="Show" value={tab} onChange={setTab} options={([["all", "All"], ["new", "New"], ["warn", "Please look"], ["skip", "Skipped"]] as const).map(([key, label]) => ({ key: key as string, label: `${label} ${count(key)}` }))} />
        </div>
        <WhiteTable wide label="Vouchers table" className="mt-3">
          <WhiteTableHead><Th>Voucher</Th><Th>Date</Th><Th>Party</Th><Th className="text-right">Amount</Th><Th>Status</Th></WhiteTableHead>
          <tbody>{rows.map((v) => <Fragment key={v.key}>
            <Row>
              <Td><button type="button" className="-my-1.5 flex min-h-9 cursor-pointer items-center gap-2 text-left font-bold hover:text-iris-foreground" aria-expanded={open === v.key} onClick={() => setOpen(open === v.key ? "" : v.key)}><ChevronRight aria-hidden className={cn("size-4 shrink-0 transition-transform", open === v.key && "rotate-90")} />{v.label}</button></Td>
              <Td className="num whitespace-nowrap text-muted-foreground">{day(v.date)}</Td><Td>{v.party}</Td><Td className="num whitespace-nowrap text-right font-bold">₹{rupees(v.amount)}</Td>
              <Td>{note(v)}</Td>
            </Row>
            {open === v.key && <tr><Td colSpan={5} className="pt-0"><div className="rounded-2xl bg-card px-4 py-2">{v.lines.map((l, n) => <div key={n} className="num flex justify-between gap-4 py-1.5"><span>{l.ledger}</span><span className="font-semibold">{rupees(l.paise)} {l.debit ? "Dr" : "Cr"}</span></div>)}</div></Td></tr>}
          </Fragment>)}</tbody>
        </WhiteTable>
        <p className="mt-3 text-sm text-muted-foreground">Also creating {plural(view.ledgers, "ledger")}.</p>
      </Panel>
      {newLedgers.length > 0 && <Grid order={2} title="New ledgers" head={["New ledger", "Group", "Opening balance"]} rows={newLedgers.map((l) => [l.label, l.group, <span key="o" className="num whitespace-nowrap">{l.opening ? `${rupees(Math.abs(l.opening))} ${l.opening < 0 ? "Dr" : "Cr"}` : "0.00"}</span>])} />}
      {skippedLedgers.length > 0 && <Grid order={2} title="Skipped ledgers" head={["Skipped ledger", "Why"]} rows={skippedLedgers.map((l) => [l.label, note(l)])} />}
      <Panel order={3} label="Confirm" className="space-y-4">
        <Notice icon={<AlertTriangle />} title="Back up this Tally company first">This tool cannot change or delete entries.</Notice>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="grid min-w-0 flex-1 basis-64 gap-2">
            <Label htmlFor="name">Type “{view.company}” to confirm</Label>
            <Input id="name" className="max-w-md" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="flex flex-wrap gap-2"><Button variant="outline" onClick={back}>Back</Button>
            <Button disabled={busy || name !== view.company || view.canSend === 0} onClick={() => send(name)}><Send aria-hidden />Send {plural(view.canSend, "entry", "entries")}</Button></div>
        </div>
      </Panel>
    </div>
  </>;
}

export const SendingView = ({ run, stop }: { run: Run; stop(): void }) => <>
  <Head title="Sending to Tally" sub="Keep TallyPrime open." actions={<Button variant="outline" onClick={stop}>Stop after this entry</Button>} />
  <div className="space-y-4">
    <Panel label="Progress" className="space-y-3">
      <p className="num text-3xl font-extrabold tracking-tight">{run.done} of {run.total} done</p>
      <progress className="h-3 w-full appearance-none overflow-hidden rounded-full bg-muted [&::-moz-progress-bar]:bg-iris [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-iris" max={run.total || 1} value={run.done} aria-label="Sending progress" />
    </Panel>
    <Grid title="Entries" head={["Entry", "Status"]} rows={run.recent.map((r) => [r.label, <Badge key="o" tone={TONE[r.outcome]}>{r.outcome}</Badge>])} />
  </div>
</>;

export function ResultView({ run, resolve, back }: { run: Run; resolve(k: string, inTally: boolean): void; back(): void }) {
  const n = (k: string) => run.counts[k] ?? 0;
  const open = run.problems.filter((p) => p.open);
  const listed = run.problems.filter((p) => !p.open);
  const figure = (k: string, tone = "") => <span className={cn("num text-3xl", tone)}>{n(k)}</span>;
  return <>
    <Head title={open.length ? "Stopped: one entry needs your check" : run.problems.length ? "Done, with problems" : "All done"} sub={`${n("created")} created. ${n("not-sent")} not sent. ${n("skipped")} skipped.`}
      actions={<><Button variant="outline" onClick={back}>Import another file</Button><DownloadLink href="/api/import/result.xlsx" main>Result Excel</DownloadLink></>} />
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4"><KpiCard label="Created" value={figure("created", "text-success")} /><KpiCard label="Not sent" value={figure("not-sent")} /><KpiCard label="Failed" value={figure("failed", "text-danger")} /><KpiCard label="Unknown" value={figure("unknown", "text-warning")} /></div>
      {open.map((p) => <Notice key={p.key} className="rounded-3xl p-5" icon={<AlertTriangle />} title={`Did ${p.label} (${p.row}) reach Tally?`}>
        <p>Tally did not reply. Open the Day Book and look, then answer.</p><div className="mt-3 flex flex-wrap gap-2"><Button variant="outline" onClick={() => resolve(p.key, true)}>Yes, it is there</Button><Button variant="outline" onClick={() => resolve(p.key, false)}>No, it is not</Button></div></Notice>)}
      {listed.length > 0 && <Grid title="Entries with a problem" head={["Entry", "Excel row", "Why"]} rows={listed.map((p) => [p.label, p.row, p.reason])} />}
    </div>
  </>;
}

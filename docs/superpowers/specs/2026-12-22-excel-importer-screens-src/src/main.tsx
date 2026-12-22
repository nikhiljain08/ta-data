import { Fragment, useState, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { AlertTriangle, ChevronDown, ChevronRight, CheckCircle2, Download, FileSpreadsheet, ListChecks, Moon, Send, ShieldCheck, Sun, Upload, ClipboardList, Lock } from "lucide-react";
import "@fontsource-variable/geist";
import "./app/globals.css";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";

type Screen = "choose" | "off" | "errors" | "confirm" | "send" | "result";
const COMPANY = "Demo Traders (test)";
const STEPS = [["Choose file", FileSpreadsheet], ["Check", ListChecks], ["Confirm", ShieldCheck], ["Send", Send], ["Result", ClipboardList]] as const;
const AT: Record<Screen, number> = { choose: 0, off: 0, errors: 1, confirm: 2, send: 3, result: 4 };
const TONE = { ok: "bg-success-bg text-success", warn: "bg-warning-bg text-warning", bad: "bg-danger-bg text-danger" };

const Head = ({ title, sub, actions }: { title: string; sub: string; actions?: ReactNode }) => (
  <header className="mb-4 flex flex-wrap items-start justify-between gap-3">
    <div><h1 className="text-xl font-semibold tracking-tight">{title}</h1><p className="mt-0.5 text-sm text-muted-foreground">{sub}</p></div>
    <div className="flex gap-2">{actions}</div>
  </header>
);
const Kpi = ({ label, value, className }: { label: string; value: string; className?: string }) => (
  <div className="rounded-xl border bg-card p-4">
    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
    <p className={cn("mt-2 text-2xl font-semibold leading-none tracking-tight tabular-nums", className)}>{value}</p>
  </div>
);
const Box = ({ children }: { children: ReactNode }) => <div className="overflow-hidden rounded-xl border bg-card">{children}</div>;
const Grid = ({ head, rows, right }: { head: string[]; rows: ReactNode[][]; right?: number }) => (
  <Box><Table>
    <TableHeader><TableRow>{head.map((h, i) => <TableHead key={h} className={cn("px-4", i === right && "text-right")}>{h}</TableHead>)}</TableRow></TableHeader>
    <TableBody>{rows.map((r, n) => <TableRow key={n}>{r.map((c, i) => <TableCell key={i} className={cn("px-4 py-3 whitespace-normal", i === right && "text-right tabular-nums")}>{c}</TableCell>)}</TableRow>)}</TableBody>
  </Table></Box>
);

const VOUCHERS = [
  { id: "Sales S-101", date: "1 Dec 2026", party: "ABC Traders", amount: "₹1,180.00", kind: "new", note: "New", tone: "ok", lines: [["ABC Traders", "1,180.00 Dr"], ["Sales", "1,000.00 Cr"], ["CGST", "90.00 Cr"], ["SGST", "90.00 Cr"]] },
  { id: "Receipt R-12", date: "2 Dec 2026", party: "ABC Traders", amount: "₹1,180.00", kind: "warn", note: "Same date and amount in Tally", tone: "warn", lines: [["Cash", "1,180.00 Dr"], ["ABC Traders", "1,180.00 Cr"]] },
  { id: "Purchase INV-55", date: "2 Dec 2026", party: "XYZ Supply", amount: "₹5,900.00", kind: "skip", note: "Already in Tally", tone: "warn", lines: [["Purchase", "5,900.00 Dr"], ["XYZ Supply", "5,900.00 Cr"]] },
] as const;

function Choose({ go }: { go: (s: Screen) => void }) {
  return <>
    <Head title="Import from Excel" sub="Nothing goes to Tally until you check it and confirm." />
    <Card><CardContent className="space-y-4">
      <div className="space-y-1.5"><Label htmlFor="co">Company</Label><div><NativeSelect id="co" className="w-72"><NativeSelectOption>{COMPANY}</NativeSelectOption></NativeSelect></div></div>
      <div className="flex flex-col items-center gap-3 rounded-xl border-2 border-dashed p-10 text-center">
        <span className="rounded-full bg-primary/10 p-3 text-primary"><Upload className="size-5" /></span>
        <p className="font-medium">Drop your Excel file here</p>
        <Button size="lg" onClick={() => go("confirm")}>Choose file</Button>
        <p className="text-xs text-muted-foreground">.xlsx, up to 5 MB</p>
      </div>
    </CardContent></Card>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
      {[["Download sample", "Filled example. Try it on a test company."], ["Download blank template", "Headings only. Fill your own data."]].map(([t, d]) => (
        <Card key={t}><CardHeader><CardTitle>{t}</CardTitle><CardDescription>{d}</CardDescription></CardHeader><CardContent><Button variant="outline" size="lg"><Download />{t!.replace("Download ", "Get ")}</Button></CardContent></Card>
      ))}
    </div>
  </>;
}

function Off({ go }: { go: (s: Screen) => void }) {
  return <>
    <Head title="Import from Excel" sub="The importer cannot reach TallyPrime on this computer." />
    <Alert className="mb-4 bg-danger-bg text-danger"><AlertTriangle /><AlertTitle>Tally is not open</AlertTitle><AlertDescription>Open TallyPrime and load your company. Keep its HTTP server on port 9000.</AlertDescription></Alert>
    <Button size="lg" onClick={() => go("choose")}>Try again</Button>
  </>;
}

function Errors({ go }: { go: (s: Screen) => void }) {
  return <>
    <Head title="Fix 3 problems in dec.xlsx" sub="Nothing was sent. Correct these cells, save, and choose the file again."
      actions={<><Button variant="outline" size="lg"><Download />Problem list</Button><Button size="lg" onClick={() => go("choose")}>Choose file again</Button></>} />
    <Grid head={["Cell", "Problem", "How to fix"]} rows={[
      [<Badge className={TONE.bad}>Ledgers D4</Badge>, "GST Type is empty, but GSTIN is filled.", "Enter Regular, Composition or Unregistered."],
      [<Badge className={TONE.bad}>Vouchers E7</Badge>, "Ledger “Sales A/c” was not found.", "Did you mean “Sales”? Or add it in the Ledgers sheet."],
      [<Badge className={TONE.bad}>Vouchers F9</Badge>, "Voucher V3: debit 1,180.00, credit 1,090.00.", "Difference is 90.00."],
    ]} />
  </>;
}

function Confirm({ go }: { go: (s: Screen) => void }) {
  const [open, setOpen] = useState<string>("Sales S-101");
  const [tab, setTab] = useState("all");
  const [name, setName] = useState("");
  const rows = VOUCHERS.filter((v) => tab === "all" || v.kind === tab);
  return <>
    <Head title="Check before sending" sub={`dec.xlsx. Select a voucher to see its entry.`} />
    <div className="mb-4 grid gap-3 sm:grid-cols-3">
      <Kpi label="Total debit" value="₹4,82,350.00" /><Kpi label="Total credit" value="₹4,82,350.00" />
      <div className="flex items-center gap-2 rounded-xl border bg-success-bg p-4 font-medium text-success"><CheckCircle2 className="size-5" />Debit and credit match</div>
    </div>
    <Tabs value={tab} onValueChange={(v) => setTab(String(v))} className="mb-3"><TabsList>
      <TabsTrigger value="all">All 43</TabsTrigger><TabsTrigger value="new">New 39</TabsTrigger><TabsTrigger value="warn">Please look 1</TabsTrigger><TabsTrigger value="skip">Skipped 3</TabsTrigger>
    </TabsList></Tabs>
    <Box><Table>
      <TableHeader><TableRow><TableHead className="px-4">Voucher</TableHead><TableHead>Date</TableHead><TableHead>Party</TableHead><TableHead className="text-right">Amount</TableHead><TableHead className="px-4">Status</TableHead></TableRow></TableHeader>
      <TableBody>{rows.map((v) => <Fragment key={v.id}>
        <TableRow>
          <TableCell className="px-4 py-3"><button className="flex items-center gap-1.5 font-medium" aria-expanded={open === v.id} onClick={() => setOpen(open === v.id ? "" : v.id)}>{open === v.id ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}{v.id}</button></TableCell>
          <TableCell>{v.date}</TableCell><TableCell>{v.party}</TableCell><TableCell className="text-right tabular-nums">{v.amount}</TableCell>
          <TableCell className="px-4"><Badge className={TONE[v.tone]}>{v.note}</Badge>{v.kind === "skip" && <Label className="mt-1.5 text-xs font-normal"><Checkbox />Send anyway</Label>}</TableCell>
        </TableRow>
        {open === v.id && <TableRow className="bg-muted/50"><TableCell colSpan={5} className="px-10 py-2">{v.lines.map(([l, a]) => <div key={l} className="flex justify-between py-0.5 tabular-nums"><span>{l}</span><span>{a}</span></div>)}</TableCell></TableRow>}
      </Fragment>)}</TableBody>
    </Table></Box>
    <p className="my-3 text-sm text-muted-foreground">Also creating 12 ledgers. Preview shows 3 of 43 vouchers.</p>
    <Card><CardContent className="space-y-3">
      <Alert className="bg-warning-bg text-warning"><AlertTriangle /><AlertTitle>Back up this Tally company first</AlertTitle><AlertDescription>This tool cannot change or delete entries.</AlertDescription></Alert>
      <Label htmlFor="name">Type “{COMPANY}” to confirm</Label>
      <Input id="name" className="h-9 max-w-sm" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} />
      <div className="flex justify-end gap-2"><Button variant="outline" size="lg" onClick={() => go("choose")}>Back</Button><Button id="send" size="lg" disabled={name !== COMPANY} onClick={() => go("send")}><Send />Send 52 entries</Button></div>
    </CardContent></Card>
  </>;
}

const Sending = ({ go }: { go: (s: Screen) => void }) => <>
  <Head title="Sending to Tally" sub="Keep TallyPrime open." actions={<Button variant="outline" size="lg" onClick={() => go("result")}>Stop after this entry</Button>} />
  <Card className="mb-4"><CardContent className="space-y-2"><p className="text-sm font-medium tabular-nums">23 of 52 done</p><Progress value={44} aria-label="Sending progress" /></CardContent></Card>
  <Grid head={["Entry", "Status"]} rows={[["Sales S-108, ABC Traders", <Badge className={TONE.ok}>Created</Badge>], ["Payment P-04, Rent", <Badge className={TONE.bad}>Failed</Badge>], ["Sales S-109, ABC Traders", <Badge variant="secondary">Sending…</Badge>]]} />
</>;

const Result = ({ go }: { go: (s: Screen) => void }) => <>
  <Head title="Stopped: 1 entry needs your check" sub="44 were created. 6 were not sent."
    actions={<><Button variant="outline" size="lg" onClick={() => go("choose")}>Import another file</Button><Button size="lg"><Download />Result Excel</Button></>} />
  <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4"><Kpi label="Created" value="44" className="text-success" /><Kpi label="Not sent" value="6" /><Kpi label="Failed" value="1" className="text-danger" /><Kpi label="Unknown" value="1" className="text-warning" /></div>
  <Alert className="mb-4 bg-warning-bg text-warning"><AlertTriangle /><AlertTitle>Did Sales S-109 (₹2,360.00, 3 Dec) reach Tally?</AlertTitle>
    <AlertDescription><p>Tally did not reply. Open the Day Book and look, then answer.</p><div className="mt-2 flex flex-wrap gap-2 text-foreground"><Button variant="outline">Yes, it is there</Button><Button variant="outline">No, it is not</Button></div></AlertDescription></Alert>
  <Grid head={["Entry", "Excel row", "Why it failed"]} rows={[["Payment P-04", "Vouchers 14", "Tally said: Voucher date is missing."]]} />
</>;

const VIEWS = { choose: Choose, off: Off, errors: Errors, confirm: Confirm, send: Sending, result: Result };

function App() {
  const hash = location.hash.slice(1);
  const [s, setS] = useState<Screen>(hash in VIEWS ? (hash as Screen) : "choose");
  const go = (next: Screen) => { setS(next); scrollTo(0, 0); };
  const View = VIEWS[s];
  return <div className="min-h-screen">
    <div className="flex flex-wrap items-center gap-1.5 border-b border-dashed px-3 py-1.5 text-xs text-muted-foreground">Design preview, sample data:
      {(Object.keys(VIEWS) as Screen[]).map((k) => <Button key={k} size="xs" variant={k === s ? "secondary" : "ghost"} onClick={() => go(k)}>{k}</Button>)}</div>
    <div className="md:grid md:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="border-b bg-sidebar md:min-h-screen md:border-r md:border-b-0">
        <div className="flex items-center gap-2 border-b px-4 py-3"><span className="flex size-7 items-center justify-center rounded-md bg-primary text-xs font-semibold text-primary-foreground">DT</span><span className="truncate text-sm font-medium">{COMPANY}</span></div>
        <p className="hidden px-4 pt-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground md:block">Excel import</p>
        <ol className="flex gap-1 p-2 md:block">{STEPS.map(([label, Icon], i) => <li key={label} aria-current={i === AT[s] ? "step" : undefined} className={cn("mb-0.5 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground", i === AT[s] && "bg-primary/10 font-medium text-primary")}>
          {i < AT[s] ? <CheckCircle2 className="size-4 text-success" /> : <Icon className="size-4" />}<span className={cn(i !== AT[s] && "max-md:sr-only")}>{label}</span></li>)}</ol>
      </aside>
      <div className="min-w-0">
        <div className="flex h-12 items-center gap-2 border-b px-4 text-sm"><span className="text-muted-foreground">Excel import</span><ChevronRight className="size-3 text-muted-foreground" /><span className="font-medium">{STEPS[AT[s]]![0]}</span><div className="flex-1" />
          <Badge variant="outline" className="gap-1.5"><span className={cn("size-1.5 rounded-full", s === "off" ? "bg-danger" : "bg-success")} />{s === "off" ? "Tally not reachable" : "Tally connected"}</Badge>
          <Badge variant="outline" className="hidden sm:inline-flex"><Lock />Writes only after you confirm</Badge>
          <Button size="icon" variant="ghost" aria-label="Switch between light and dark" onClick={() => document.documentElement.classList.toggle("dark")}><Sun className="dark:hidden" /><Moon className="hidden dark:block" /></Button></div>
        <main className="mx-auto max-w-4xl p-4 md:p-6"><View go={go} /></main>
      </div>
    </div>
  </div>;
}
createRoot(document.getElementById("root")!).render(<App />);

import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatDecimal, formatDrCr } from "@/lib/format/money";
import { DateText } from "@/components/ui/date-text";
import type { OutstandingResult, RegisterResult, TrialBalanceResult } from "@/lib/reports/types";

const TH = "px-3 py-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground";
const TD = "px-3 py-2 text-sm";
const NUM = "num text-right whitespace-nowrap";
const n = (x: number): string => x.toLocaleString("en-IN");
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

function Table({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card print:border-0">
      <table aria-label={label} className="w-full min-w-[640px] border-collapse text-left">
        {children}
      </table>
    </div>
  );
}

const hasMany = (rows: { currency: string }[]): boolean => new Set(rows.map((r) => r.currency)).size > 1;

export function TrialBalanceTable({ result, showCompany }: { result: TrialBalanceResult; showCompany: boolean }) {
  const many = result.totals.length > 1;
  return (
    <div className="space-y-3">
      <Table label="Trial balance by group">
        <thead className="border-b border-border bg-muted/40 print:bg-transparent">
          <tr>
            {showCompany && <th scope="col" className={TH}>Company</th>}
            <th scope="col" className={TH}>Group</th>
            <th scope="col" className={cn(TH, "text-right")}>Ledgers</th>
            {many && <th scope="col" className={TH}>Cur</th>}
            <th scope="col" className={cn(TH, "text-right")}>Debit</th>
            <th scope="col" className={cn(TH, "text-right")}>Credit</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r) => (
            <tr key={`${r.companyId}-${r.group}`} className="border-b border-border/60 last:border-0">
              {showCompany && <td className={TD}>{r.companyName}</td>}
              <td className={TD}>
                <span className="font-medium text-foreground">{r.group}</span>
                {r.path.length > 1 && <span className="block text-[11px] text-muted-foreground">{r.path.slice(0, -1).join(" › ")}</span>}
              </td>
              <td className={cn(TD, NUM)}>{n(r.ledgerCount)}</td>
              {many && <td className={cn(TD, "text-xs text-muted-foreground")}>{r.currency}</td>}
              <td className={cn(TD, NUM)}>{r.debit === "0.00" ? "" : formatDecimal(r.debit)}</td>
              <td className={cn(TD, NUM)}>{r.credit === "0.00" ? "" : formatDecimal(r.credit)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {result.totals.map((t) => (
            <tr key={t.currency} className="border-t-2 border-border bg-muted/30 font-semibold print:bg-transparent">
              <th scope="row" colSpan={(showCompany ? 3 : 2) + (many ? 1 : 0)} className={cn(TD, "text-left")}>
                Total{many ? ` (${t.currency})` : ""}
              </th>
              <td className={cn(TD, NUM)}>{formatDecimal(t.debit)}</td>
              <td className={cn(TD, NUM)}>{formatDecimal(t.credit)}</td>
            </tr>
          ))}
        </tfoot>
      </Table>
      {result.totals.map((t) =>
        t.balanced ? (
          <p key={t.currency} className="text-xs text-muted-foreground">
            {many ? `${t.currency}: ` : ""}Debit and credit are equal.
          </p>
        ) : (
          <p key={t.currency} role="note" className="rounded-lg border border-border bg-warning/10 px-3 py-2 text-sm text-foreground">
            <strong>{many ? `${t.currency}: ` : ""}Debit and credit do not match.</strong> Debit is {formatDecimal(t.debit)} and credit is {formatDecimal(t.credit)}; the difference is{" "}
            <span className="num font-semibold">{formatDecimal(t.difference.replace(/^-/, ""))}</span> {t.difference.startsWith("-") ? "more on the credit side" : "more on the debit side"}. Balances are as of the last sync, and Tally&apos;s own trial balance
            may include items this copy does not (for example opening stock and profit for the period).
          </p>
        ),
      )}
    </div>
  );
}

export function RegisterTable({ result, showCompany }: { result: RegisterResult; showCompany: boolean }) {
  const registered = result.kind !== "day-book";
  const many = result.totals.length > 1 || hasMany(result.rows.map((r) => ({ currency: str(r["currency"]) })));
  const amountLabel = result.kind === "sales-register" ? "Sales value" : result.kind === "purchase-register" ? "Purchase value" : "Amount";
  const cols = 4 + (showCompany ? 1 : 0) + (many ? 1 : 0);
  return (
    <div className="space-y-4">
      <Table label={result.kind === "day-book" ? "Day book" : result.kind === "sales-register" ? "Sales register" : "Purchase register"}>
        <thead className="border-b border-border bg-muted/40 print:bg-transparent">
          <tr>
            <th scope="col" className={TH}>Date</th>
            <th scope="col" className={TH}>Voucher</th>
            <th scope="col" className={TH}>Type</th>
            <th scope="col" className={TH}>Party</th>
            {showCompany && <th scope="col" className={TH}>Company</th>}
            {many && <th scope="col" className={TH}>Cur</th>}
            <th scope="col" className={cn(TH, "text-right")}>{amountLabel}</th>
            {registered && <th scope="col" className={cn(TH, "text-right")}>Voucher total</th>}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r) => (
            <tr key={str(r["id"])} className="border-b border-border/60 last:border-0">
              <td className={cn(TD, "whitespace-nowrap")}><DateText value={str(r["date"])} /></td>
              <td className={TD}>
                <Link href={`/voucher/${str(r["id"])}`} className="num font-medium text-primary hover:underline">{str(r["voucher_number"]) || `#${str(r["id"])}`}</Link>
              </td>
              <td className={TD}>{str(r["voucher_type"])}</td>
              <td className={TD}>
                {str(r["party_ledger"]) || "—"}
                {str(r["narration"]) && <span className="block max-w-xs truncate text-[11px] text-muted-foreground">{str(r["narration"])}</span>}
              </td>
              {showCompany && <td className={TD}>{str(r["company_name"])}</td>}
              {many && <td className={cn(TD, "text-xs text-muted-foreground")}>{str(r["currency"])}</td>}
              <td className={cn(TD, NUM)}>{formatDecimal(str(r["amount"]))}</td>
              {registered && <td className={cn(TD, NUM)}>{formatDecimal(str(r["voucher_total"]))}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {result.totals.map((t) => (
            <tr key={t.currency} className="border-t-2 border-border bg-muted/30 font-semibold print:bg-transparent">
              <th scope="row" colSpan={cols} className={cn(TD, "text-left")}>
                Total{many ? ` (${t.currency})` : ""}, all {n(t.count)} voucher{t.count === 1 ? "" : "s"}
              </th>
              <td className={cn(TD, NUM)}>{formatDecimal(t.amount)}</td>
              {registered && <td className={cn(TD, NUM)}>{formatDecimal(t.voucherTotal)}</td>}
            </tr>
          ))}
        </tfoot>
      </Table>
      {result.byType.length > 0 && (
        <section aria-label="By voucher type">
          <h2 className="mb-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">By voucher type</h2>
          <Table label="Totals by voucher type">
            <thead className="border-b border-border bg-muted/40 print:bg-transparent">
              <tr>
                <th scope="col" className={TH}>Type</th>
                {many && <th scope="col" className={TH}>Cur</th>}
                <th scope="col" className={cn(TH, "text-right")}>Vouchers</th>
                <th scope="col" className={cn(TH, "text-right")}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {result.byType.map((t) => (
                <tr key={`${t.currency}-${t.voucherType}`} className="border-b border-border/60 last:border-0">
                  <td className={TD}>{t.voucherType}</td>
                  {many && <td className={cn(TD, "text-xs text-muted-foreground")}>{t.currency}</td>}
                  <td className={cn(TD, NUM)}>{n(t.count)}</td>
                  <td className={cn(TD, NUM)}>{formatDecimal(t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </section>
      )}
      <ExcludedNote excluded={result.excluded} />
    </div>
  );
}

export function ExcludedNote({ excluded }: { excluded: { cancelled: number; optional: number } }) {
  const parts = [excluded.cancelled > 0 && `${excluded.cancelled} cancelled`, excluded.optional > 0 && `${excluded.optional} optional`].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="text-xs text-muted-foreground">Left out of the rows and totals: {parts.join(" and ")} voucher{excluded.cancelled + excluded.optional === 1 ? "" : "s"} in this period.</p>;
}

export function OutstandingTable({ result, showCompany }: { result: OutstandingResult; showCompany: boolean }) {
  const many = result.totals.length > 1;
  const word = result.side === "receivable" ? "receivable" : "payable";
  return (
    <div className="space-y-4">
      <Table label={`Outstanding ${word}s`}>
        <thead className="border-b border-border bg-muted/40 print:bg-transparent">
          <tr>
            <th scope="col" className={TH}>Party</th>
            <th scope="col" className={TH}>Group</th>
            {showCompany && <th scope="col" className={TH}>Company</th>}
            {many && <th scope="col" className={TH}>Cur</th>}
            <th scope="col" className={cn(TH, "text-right")}>Balance</th>
          </tr>
        </thead>
        <tbody>
          {result.rows.map((r) => (
            <tr key={str(r["id"])} className="border-b border-border/60 last:border-0">
              <td className={TD}>
                <Link href={`/ledger/${str(r["id"])}`} className="font-medium text-primary hover:underline">{str(r["name"])}</Link>
                {r["is_advance"] === true && <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">Advance</span>}
              </td>
              <td className={cn(TD, "text-muted-foreground")}>{str(r["parent"])}</td>
              {showCompany && <td className={TD}>{str(r["company_name"])}</td>}
              {many && <td className={cn(TD, "text-xs text-muted-foreground")}>{str(r["currency"])}</td>}
              <td className={cn(TD, NUM)}>{formatDrCr(str(r["closing_balance"]))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          {result.totals.map((t) => (
            <FootRows key={t.currency} t={t} many={many} cols={2 + (showCompany ? 1 : 0) + (many ? 1 : 0)} />
          ))}
        </tfoot>
      </Table>
      <p className="text-xs text-muted-foreground">
        Balances are the current closing balances from the last sync. There is no ageing because the synced data has no bill dates. Advances (a balance on the other side) are listed but not netted into the outstanding total.
      </p>
    </div>
  );
}

function FootRows({ t, many, cols }: { t: OutstandingResult["totals"][number]; many: boolean; cols: number }) {
  const suffix = many ? ` (${t.currency})` : "";
  const row = "border-t border-border bg-muted/30 print:bg-transparent";
  return (
    <>
      <tr className={cn(row, "border-t-2 font-semibold")}>
        <th scope="row" colSpan={cols} className={cn(TD, "text-left")}>Total outstanding{suffix}, {n(t.count)} ledger{t.count === 1 ? "" : "s"}</th>
        <td className={cn(TD, NUM)}>{formatDecimal(t.outstanding)}</td>
      </tr>
      <tr className={row}>
        <th scope="row" colSpan={cols} className={cn(TD, "text-left font-normal text-muted-foreground")}>Advances (other side){suffix}</th>
        <td className={cn(TD, NUM, "text-muted-foreground")}>{formatDecimal(t.advances)}</td>
      </tr>
      <tr className={row}>
        <th scope="row" colSpan={cols} className={cn(TD, "text-left font-normal text-muted-foreground")}>Net of advances{suffix}</th>
        <td className={cn(TD, NUM, "text-muted-foreground")}>{formatDecimal(t.net)}</td>
      </tr>
    </>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage?: (p: number) => void }) {
  if (total <= pageSize) return null;
  const from = page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  const last = Math.ceil(total / pageSize) - 1;
  const btn = "rounded-md border border-border px-2.5 py-1 text-xs hover:bg-muted disabled:pointer-events-none disabled:opacity-40";
  return (
    <nav aria-label="Pages" className="flex items-center justify-between gap-3 text-xs text-muted-foreground print:hidden">
      <span>
        Rows {n(from)}–{n(to)} of {n(total)}. Totals cover all {n(total)}.
      </span>
      <span className="flex gap-2">
        <button type="button" className={btn} disabled={page <= 0} onClick={() => onPage?.(page - 1)}>Previous</button>
        <button type="button" className={btn} disabled={page >= last} onClick={() => onPage?.(page + 1)}>Next</button>
      </span>
    </nav>
  );
}

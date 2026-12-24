import type { ReactNode } from "react";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { formatDecimal, formatDrCr } from "@/lib/format/money";
import { Button } from "@/components/ui/button";
import { DateText } from "@/components/ui/date-text";
import { Notice } from "@/components/ui/notice";
import { Pill } from "@/components/ui/pill";
import { VoucherTypePill } from "@/components/ui/voucher-type-pill";
import { NOTICE_ON_PAPER, NUM, ReportFigures, ReportPanel, ReportTable, ROW, SUBTOTAL, TD, TH, TOTAL } from "@/components/reports/report-parts";
import type { OutstandingResult, RegisterResult, TrialBalanceResult } from "@/lib/reports/types";

const n = (x: number): string => x.toLocaleString("en-IN");
const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

const hasMany = (rows: { currency: string }[]): boolean => new Set(rows.map((r) => r.currency)).size > 1;

export function TrialBalanceTable({ result, showCompany }: { result: TrialBalanceResult; showCompany: boolean }) {
  const many = result.totals.length > 1;
  return (
    <div className="space-y-4">
      <ReportFigures figures={result.totals.flatMap((t) => {
        const suffix = many ? ` (${t.currency})` : "";
        return [
          { key: `${t.currency}-dr`, label: `Total debit${suffix}`, value: t.debit, currency: t.currency },
          { key: `${t.currency}-cr`, label: `Total credit${suffix}`, value: t.credit, currency: t.currency },
          { key: `${t.currency}-diff`, label: `Difference${suffix}`, value: t.difference.replace(/^-/, ""), currency: t.currency, note: t.balanced ? "Debit and credit agree" : t.difference.startsWith("-") ? "More on the credit side" : "More on the debit side" },
        ];
      })} />
      {result.totals.map((t) => !t.balanced && (
        <Notice key={t.currency} role="note" className={NOTICE_ON_PAPER}>
          <strong>{many ? `${t.currency}: ` : ""}Debit and credit do not match.</strong> Debit is {formatDecimal(t.debit)} and credit is {formatDecimal(t.credit)}; the difference is{" "}
          <span className="num font-semibold">{formatDecimal(t.difference.replace(/^-/, ""))}</span> {t.difference.startsWith("-") ? "more on the credit side" : "more on the debit side"}. Balances are as of the last sync, and Tally&apos;s own trial balance
          may include items this copy does not (for example opening stock and profit for the period).
        </Notice>
      ))}
      <ReportPanel order={4} title="Ledger groups">
        <ReportTable label="Trial balance by group">
          <thead>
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
              <tr key={`${r.companyId}-${r.group}`} className={ROW}>
                {showCompany && <td className={TD}>{r.companyName}</td>}
                <td className={TD}>
                  <span className="font-medium text-foreground">{r.group}</span>
                  {r.path.length > 1 && <span className="block text-xs text-muted-foreground">{r.path.slice(0, -1).join(" › ")}</span>}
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
              <tr key={t.currency} className={TOTAL}>
                <th scope="row" colSpan={(showCompany ? 3 : 2) + (many ? 1 : 0)} className={cn(TD, "text-left")}>
                  Total{many ? ` (${t.currency})` : ""}
                </th>
                <td className={cn(TD, NUM)}>{formatDecimal(t.debit)}</td>
                <td className={cn(TD, NUM)}>{formatDecimal(t.credit)}</td>
              </tr>
            ))}
          </tfoot>
        </ReportTable>
        {result.totals.map((t) => t.balanced && (
          <p key={t.currency} className="mt-3 px-1 text-xs text-muted-foreground">
            {many ? `${t.currency}: ` : ""}Debit and credit are equal.
          </p>
        ))}
      </ReportPanel>
    </div>
  );
}

export function RegisterTable({ result, showCompany, pager }: { result: RegisterResult; showCompany: boolean; pager?: ReactNode }) {
  const registered = result.kind !== "day-book";
  const many = result.totals.length > 1 || hasMany(result.rows.map((r) => ({ currency: str(r["currency"]) })));
  const amountLabel = result.kind === "sales-register" ? "Sales value" : result.kind === "purchase-register" ? "Purchase value" : "Amount";
  const cols = 4 + (showCompany ? 1 : 0) + (many ? 1 : 0);
  return (
    <div className="space-y-4">
      <ReportFigures figures={result.totals.flatMap((t) => {
        const suffix = many ? ` (${t.currency})` : "";
        return [
          { key: `${t.currency}-amount`, label: `${amountLabel}${suffix}`, value: t.amount, currency: t.currency },
          ...(registered && t.voucherTotal !== undefined ? [{ key: `${t.currency}-total`, label: `Voucher total${suffix}`, value: t.voucherTotal, currency: t.currency }] : []),
          { key: `${t.currency}-count`, label: `Vouchers${suffix}`, value: t.count },
        ];
      })} />
      <ReportPanel order={3} title="Vouchers" action={<Pill>{n(result.total)}</Pill>}>
        <ReportTable label={result.kind === "day-book" ? "Day book" : result.kind === "sales-register" ? "Sales register" : "Purchase register"}>
          <thead>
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
              <tr key={str(r["id"])} className={ROW}>
                <td className={cn(TD, "whitespace-nowrap text-muted-foreground")}><DateText value={str(r["date"])} /></td>
                <td className={TD}>
                  <Link href={`/voucher/${str(r["id"])}`} className="num whitespace-nowrap font-bold hover:text-primary hover:underline">{str(r["voucher_number"]) || `#${str(r["id"])}`}</Link>
                </td>
                <td className={TD}><VoucherTypePill type={str(r["voucher_type"])} /></td>
                <td className={TD}>
                  {str(r["party_ledger"]) || "—"}
                  {str(r["narration"]) && <span className="block max-w-xs truncate text-xs text-muted-foreground">{str(r["narration"])}</span>}
                </td>
                {showCompany && <td className={TD}>{str(r["company_name"])}</td>}
                {many && <td className={cn(TD, "text-xs text-muted-foreground")}>{str(r["currency"])}</td>}
                <td className={cn(TD, NUM, "font-bold")}>{formatDecimal(str(r["amount"]))}</td>
                {registered && <td className={cn(TD, NUM)}>{formatDecimal(str(r["voucher_total"]))}</td>}
              </tr>
            ))}
          </tbody>
          <tfoot>
            {result.totals.map((t) => (
              <tr key={t.currency} className={TOTAL}>
                <th scope="row" colSpan={cols} className={cn(TD, "text-left")}>
                  Total{many ? ` (${t.currency})` : ""}, all {n(t.count)} voucher{t.count === 1 ? "" : "s"}
                </th>
                <td className={cn(TD, NUM)}>{formatDecimal(t.amount)}</td>
                {registered && <td className={cn(TD, NUM)}>{formatDecimal(t.voucherTotal)}</td>}
              </tr>
            ))}
          </tfoot>
        </ReportTable>
        {pager}
        <ExcludedNote excluded={result.excluded} />
      </ReportPanel>
      {result.byType.length > 0 && (
        <ReportPanel order={4} title="By voucher type">
          <ReportTable label="Totals by voucher type" width="min-w-[420px]">
            <thead>
              <tr>
                <th scope="col" className={TH}>Type</th>
                {many && <th scope="col" className={TH}>Cur</th>}
                <th scope="col" className={cn(TH, "text-right")}>Vouchers</th>
                <th scope="col" className={cn(TH, "text-right")}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {result.byType.map((t) => (
                <tr key={`${t.currency}-${t.voucherType}`} className={ROW}>
                  <td className={TD}><VoucherTypePill type={t.voucherType} /></td>
                  {many && <td className={cn(TD, "text-xs text-muted-foreground")}>{t.currency}</td>}
                  <td className={cn(TD, NUM)}>{n(t.count)}</td>
                  <td className={cn(TD, NUM)}>{formatDecimal(t.amount)}</td>
                </tr>
              ))}
            </tbody>
          </ReportTable>
        </ReportPanel>
      )}
    </div>
  );
}

export function ExcludedNote({ excluded }: { excluded: { cancelled: number; optional: number } }) {
  const parts = [excluded.cancelled > 0 && `${excluded.cancelled} cancelled`, excluded.optional > 0 && `${excluded.optional} optional`].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="mt-3 px-1 text-xs text-muted-foreground">Left out of the rows and totals: {parts.join(" and ")} voucher{excluded.cancelled + excluded.optional === 1 ? "" : "s"} in this period.</p>;
}

export function OutstandingTable({ result, showCompany, pager }: { result: OutstandingResult; showCompany: boolean; pager?: ReactNode }) {
  const many = result.totals.length > 1;
  const word = result.side === "receivable" ? "receivable" : "payable";
  return (
    <div className="space-y-4">
      <ReportFigures figures={result.totals.flatMap((t) => {
        const suffix = many ? ` (${t.currency})` : "";
        return [
          { key: `${t.currency}-out`, label: `Total outstanding${suffix}`, value: t.outstanding, currency: t.currency, note: `${n(t.count)} ledger${t.count === 1 ? "" : "s"}` },
          { key: `${t.currency}-adv`, label: `Advances${suffix}`, value: t.advances, currency: t.currency, note: "On the other side" },
          { key: `${t.currency}-net`, label: `Net of advances${suffix}`, value: t.net, currency: t.currency },
        ];
      })} />
      <ReportPanel order={4} title={result.side === "receivable" ? "Who owes you" : "Whom you owe"} action={<Pill>{n(result.total)}</Pill>}>
        <ReportTable label={`Outstanding ${word}s`}>
          <thead>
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
              <tr key={str(r["id"])} className={ROW}>
                <td className={TD}>
                  <Link href={`/ledger/${str(r["id"])}`} className="font-bold hover:text-primary hover:underline">{str(r["name"])}</Link>
                  {r["is_advance"] === true && <Pill tone="amber" className="ml-2">Advance</Pill>}
                </td>
                <td className={cn(TD, "text-muted-foreground")}>{str(r["parent"])}</td>
                {showCompany && <td className={TD}>{str(r["company_name"])}</td>}
                {many && <td className={cn(TD, "text-xs text-muted-foreground")}>{str(r["currency"])}</td>}
                <td className={cn(TD, NUM, "font-bold")}>{formatDrCr(str(r["closing_balance"]))}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            {result.totals.map((t) => (
              <FootRows key={t.currency} t={t} many={many} cols={2 + (showCompany ? 1 : 0) + (many ? 1 : 0)} />
            ))}
          </tfoot>
        </ReportTable>
        {pager}
        <p className="mt-3 max-w-4xl px-1 text-xs text-muted-foreground">
          Balances are the current closing balances from the last sync. There is no ageing because the synced data has no bill dates. Advances (a balance on the other side) are listed but not netted into the outstanding total.
        </p>
      </ReportPanel>
    </div>
  );
}

function FootRows({ t, many, cols }: { t: OutstandingResult["totals"][number]; many: boolean; cols: number }) {
  const suffix = many ? ` (${t.currency})` : "";
  return (
    <>
      <tr className={TOTAL}>
        <th scope="row" colSpan={cols} className={cn(TD, "text-left")}>Total outstanding{suffix}, {n(t.count)} ledger{t.count === 1 ? "" : "s"}</th>
        <td className={cn(TD, NUM)}>{formatDecimal(t.outstanding)}</td>
      </tr>
      <tr>
        <th scope="row" colSpan={cols} className={cn(TD, "text-left font-normal text-muted-foreground")}>Advances (other side){suffix}</th>
        <td className={cn(TD, NUM, "text-muted-foreground")}>{formatDecimal(t.advances)}</td>
      </tr>
      <tr className={SUBTOTAL}>
        <th scope="row" colSpan={cols} className={cn(TD, "text-left")}>Net of advances{suffix}</th>
        <td className={cn(TD, NUM)}>{formatDecimal(t.net)}</td>
      </tr>
    </>
  );
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage?: (p: number) => void }) {
  if (total <= pageSize) return null;
  const from = page * pageSize + 1;
  const to = Math.min(total, (page + 1) * pageSize);
  const last = Math.ceil(total / pageSize) - 1;
  return (
    <nav aria-label="Pages" className="mt-4 flex flex-wrap items-center justify-between gap-3 px-1 text-sm text-muted-foreground print:hidden">
      <span>
        Rows {n(from)}–{n(to)} of {n(total)}. Totals cover all {n(total)}.
      </span>
      <span className="flex gap-2">
        <Button size="sm" variant="outline" disabled={page <= 0} onClick={() => onPage?.(page - 1)}>Previous</Button>
        <Button size="sm" variant="outline" disabled={page >= last} onClick={() => onPage?.(page + 1)}>Next</Button>
      </span>
    </nav>
  );
}

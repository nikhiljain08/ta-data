import { cn } from "@/lib/utils";
import { formatDecimal } from "@/lib/format/money";
import type { BalanceSheetResult, BalanceSheetStatement, ProfitLossResult, ProfitLossSectionKey, ProfitLossStatement, StatementSection, StockMissing } from "@/lib/reports/types";

const TD = "px-3 py-1.5 text-sm";
const NUM = "num text-right whitespace-nowrap";
const CREDIT: readonly ProfitLossSectionKey[] = ["sales", "direct-income", "indirect-income"];
const n = (x: number): string => x.toLocaleString("en-IN");
const absText = (v: string): string => v.replace(/^-/, "");

/** An amount on its section's natural side prints plain; one on the other side prints with Dr or Cr, never a bare minus (Tally exports debits as negative). */
function sided(amount: string, natural: "Dr" | "Cr"): string {
  if (!amount.startsWith("-")) return formatDecimal(amount);
  const shown = formatDecimal(absText(amount));
  return shown === formatDecimal("0") ? shown : `${shown} ${natural === "Dr" ? "Cr" : "Dr"}`;
}

function SectionRows({ section, natural }: { section: StatementSection; natural: "Dr" | "Cr" }) {
  return (
    <>
      <tr className="border-t border-border bg-muted/30 font-semibold print:bg-transparent">
        <th scope="row" className={cn(TD, "text-left")}>{section.label}</th>
        <td className={cn(TD, NUM)}>{sided(section.total, natural)}</td>
      </tr>
      {section.rows.map((r) => (
        <tr key={r.path.join(">")} className="border-t border-border/50">
          <th scope="row" className={cn(TD, "text-left font-normal text-foreground")} style={{ paddingLeft: `${0.75 + r.path.length * 0.9}rem` }}>
            {r.path.length === 1 ? <span className="italic text-muted-foreground">Ledgers directly in {r.group}</span> : r.group}
          </th>
          <td className={cn(TD, NUM, "text-muted-foreground")}>{sided(r.amount, natural)}</td>
        </tr>
      ))}
    </>
  );
}

function StockLine({ label, amount }: { label: string; amount: string }) {
  return (
    <tr className="border-t border-border bg-muted/30 font-semibold print:bg-transparent">
      <th scope="row" className={cn(TD, "text-left")}>{label}</th>
      <td className={cn(TD, NUM)}>{sided(amount, "Dr")}</td>
    </tr>
  );
}

const STOCK_WHY: Record<StockMissing, string> = {
  reading: "The stock value for this period has not been read from Tally yet. It comes in with the next syncs.",
  date: "Stock values are kept for month ends, for 31 March in older years, and for today. Choose a period that starts on the first of a month and ends on one of those days.",
  "by-hand": "Stock is entered by hand in ledgers under Stock-in-Hand, and those values are not read by date.",
};

/** Said next to the profit it changes, not in the small print: without stock the profit is not Tally's. */
function StockNote({ missing, many }: { missing: NonNullable<ProfitLossStatement["stockMissing"]>; many: boolean }) {
  return (
    <p role="note" className="rounded-lg border border-border bg-warning/10 px-3 py-2 text-sm text-foreground">
      <strong>Opening and closing stock are not counted, so profit can differ from Tally&apos;s.</strong> {STOCK_WHY[missing.reason]}
      {many && ` This is about ${missing.companies.join(", ")}.`}
    </p>
  );
}

function ResultLine({ label, amount, loss, emphasis }: { label: string; amount: string; loss: boolean; emphasis?: boolean }) {
  return (
    <tr className={cn("border-t-2 border-border font-semibold", emphasis ? "bg-muted/50 print:bg-transparent" : "bg-muted/30 print:bg-transparent", loss && "text-[color:var(--danger)]")}>
      <th scope="row" className={cn(TD, "text-left")}>{label}</th>
      <td className={cn(TD, NUM)}>{formatDecimal(absText(amount))}</td>
    </tr>
  );
}

function Statement({ s, many }: { s: ProfitLossStatement; many: boolean }) {
  const income = s.sections.filter((x) => x.key === "sales" || x.key === "direct-income");
  const cost = s.sections.filter((x) => x.key === "purchases" || x.key === "direct-expense");
  const other = s.sections.filter((x) => x.key === "indirect-income" || x.key === "indirect-expense");
  const gross = s.grossProfit.startsWith("-");
  return (
    <section aria-label={`Profit and loss (${s.currency})`} className="space-y-1">
      {many && <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{s.currency}</h2>}
      <div className="overflow-x-auto rounded-xl border border-border bg-card print:border-0">
        <table aria-label={`Profit and loss, ${s.currency}`} className="w-full min-w-[420px] border-collapse text-left">
          <tbody>
            {income.map((sec) => <SectionRows key={sec.key} section={sec} natural="Cr" />)}
            {s.stock !== null && <StockLine label="Closing stock" amount={s.stock.closing} />}
            {s.stock !== null && <StockLine label="Opening stock" amount={s.stock.opening} />}
            {cost.map((sec) => <SectionRows key={sec.key} section={sec} natural="Dr" />)}
            <ResultLine label={gross ? "Gross loss" : "Gross profit"} amount={s.grossProfit} loss={gross} />
            {other.map((sec) => <SectionRows key={sec.key} section={sec} natural={CREDIT.includes(sec.key) ? "Cr" : "Dr"} />)}
            <ResultLine label={s.netIsLoss ? "Net loss" : "Net profit"} amount={s.netProfit} loss={s.netIsLoss} emphasis />
          </tbody>
        </table>
      </div>
      {s.stockMissing !== null && <StockNote missing={s.stockMissing} many={s.companyIds.length > 1} />}
    </section>
  );
}

export function ProfitLossTable({ result }: { result: ProfitLossResult }) {
  const many = result.statements.length > 1;
  const left = [result.cancelledCount > 0 ? `${n(result.cancelledCount)} cancelled` : "", result.optionalCount > 0 ? `${n(result.optionalCount)} optional` : ""].filter(Boolean);
  return (
    <div className="space-y-4">
      {result.statements.map((s) => <Statement key={s.currency} s={s} many={many} />)}
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>Income is shown as credit and expense as debit; an amount marked Dr or Cr is on the other side.</p>
        {left.length > 0 && <p>{left.join(" and ")} voucher{result.cancelledCount + result.optionalCount === 1 ? "" : "s"} in the period {result.cancelledCount + result.optionalCount === 1 ? "is" : "are"} left out of every figure.</p>}
      </div>
    </div>
  );
}

function Side({ title, sections, natural, total, totalLabel }: { title: string; sections: StatementSection[]; natural: "Dr" | "Cr"; total: string; totalLabel: string }) {
  const shown = sections.filter((x) => x.rows.length > 0 || !/^0+\.0+$/.test(x.total));
  return (
    <div className="overflow-x-auto rounded-xl border border-border bg-card print:border-0">
      <table aria-label={title} className="w-full min-w-[300px] border-collapse text-left">
        <caption className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{title}</caption>
        <tbody>
          {shown.length === 0 && (
            <tr>
              <td className={cn(TD, "text-muted-foreground")} colSpan={2}>Nothing on this side.</td>
            </tr>
          )}
          {shown.map((sec) => <SectionRows key={sec.key} section={sec} natural={natural} />)}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-border bg-muted/50 font-semibold print:bg-transparent">
            <th scope="row" className={cn(TD, "text-left")}>{totalLabel}</th>
            <td className={cn(TD, NUM)}>{sided(total, natural)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function Sheet({ s, many }: { s: BalanceSheetStatement; many: boolean }) {
  return (
    <section aria-label={`Balance sheet (${s.currency})`} className="space-y-2">
      {many && <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{s.currency}</h2>}
      <div className="grid gap-3 md:grid-cols-2 print:grid-cols-2">
        <Side title="Liabilities" sections={s.liabilities} natural="Cr" total={s.totalLiabilities} totalLabel="Total liabilities" />
        <Side title="Assets" sections={s.assets} natural="Dr" total={s.totalAssets} totalLabel="Total assets" />
      </div>
      {!s.balanced && (
        <p role="note" className="rounded-lg border border-border bg-warning/10 px-3 py-2 text-sm text-foreground">
          <strong>{many ? `${s.currency}: ` : ""}Assets and liabilities do not agree.</strong> Difference{" "}
          <span className="num font-semibold">{formatDecimal(absText(s.difference))}</span>, {s.difference.startsWith("-") ? "more on the liabilities side" : "more on the assets side"}. It is shown as it is, not forced to balance.
        </p>
      )}
    </section>
  );
}

export function BalanceSheetTable({ result }: { result: BalanceSheetResult }) {
  const many = result.statements.length > 1;
  return (
    <div className="space-y-4">
      {result.statements.map((s) => <Sheet key={s.currency} s={s} many={many} />)}
      <div className="space-y-1 text-xs text-muted-foreground">
        <p role="note">Profit for the period is not carried into capital here.</p>
        <p>Current balances as of the last sync. Assets are shown as debit and liabilities as credit; an amount marked Dr or Cr is on the other side.</p>
      </div>
    </div>
  );
}

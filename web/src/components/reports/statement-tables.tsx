import { cn } from "@/lib/utils";
import { formatDecimal } from "@/lib/format/money";
import { Notice } from "@/components/ui/notice";
import { NUM, ReportFigures, ReportPanel, ReportTable, ROW, SUBTOTAL, TD, TOTAL } from "@/components/reports/report-parts";
import type { BalanceSheetResult, BalanceSheetStatement, ProfitLossResult, ProfitLossSectionKey, ProfitLossStatement, StatementSection, StockMissing } from "@/lib/reports/types";

const CREDIT: readonly ProfitLossSectionKey[] = ["sales", "direct-income", "indirect-income"];
const n = (x: number): string => x.toLocaleString("en-IN");
const absText = (v: string): string => v.replace(/^-/, "");

/** An amount on its section's natural side prints plain; one on the other side prints with Dr or Cr, never a bare minus (Tally exports debits as negative). */
function sided(amount: string, natural: "Dr" | "Cr"): string {
  if (!amount.startsWith("-")) return formatDecimal(amount);
  const shown = formatDecimal(absText(amount));
  return shown === formatDecimal("0") ? shown : `${shown} ${natural === "Dr" ? "Cr" : "Dr"}`;
}

/** The same rule for a tile, where the side goes in the note. */
function sidedFigure(amount: string, natural: "Dr" | "Cr"): { value: string; note?: string } {
  return amount.startsWith("-") ? { value: absText(amount), note: natural === "Dr" ? "On the credit side" : "On the debit side" } : { value: amount };
}

function SectionRows({ section, natural }: { section: StatementSection; natural: "Dr" | "Cr" }) {
  return (
    <>
      <tr className="font-bold">
        <th scope="row" className={cn(TD, "text-left")}>{section.label}</th>
        <td className={cn(TD, NUM)}>{sided(section.total, natural)}</td>
      </tr>
      {section.rows.map((r) => (
        <tr key={r.path.join(">")} className={ROW}>
          <th scope="row" className={cn(TD, "text-left font-normal text-foreground")} style={{ paddingLeft: `${1 + r.path.length * 0.9}rem` }}>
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
    <tr className="font-bold">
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
    <Notice role="note" className="mt-4 print:px-0 print:text-foreground!">
      <strong>Opening and closing stock are not counted, so profit can differ from Tally&apos;s.</strong> {STOCK_WHY[missing.reason]}
      {many && ` This is about ${missing.companies.join(", ")}.`}
    </Notice>
  );
}

function ResultLine({ label, amount, loss, emphasis }: { label: string; amount: string; loss: boolean; emphasis?: boolean }) {
  return (
    <tr className={cn(emphasis ? TOTAL : SUBTOTAL, loss && "bg-danger text-danger")}>
      <th scope="row" className={cn(TD, "text-left")}>{label}</th>
      <td className={cn(TD, NUM)}>{formatDecimal(absText(amount))}</td>
    </tr>
  );
}

function Statement({ s, many, order }: { s: ProfitLossStatement; many: boolean; order: number }) {
  const income = s.sections.filter((x) => x.key === "sales" || x.key === "direct-income");
  const cost = s.sections.filter((x) => x.key === "purchases" || x.key === "direct-expense");
  const other = s.sections.filter((x) => x.key === "indirect-income" || x.key === "indirect-expense");
  const gross = s.grossProfit.startsWith("-");
  return (
    <ReportPanel order={order} label={`Profit and loss (${s.currency})`} title={many ? s.currency : "Income and expense"}>
      <ReportTable label={`Profit and loss, ${s.currency}`} width="">
        <tbody>
          {income.map((sec) => <SectionRows key={sec.key} section={sec} natural="Cr" />)}
          {s.stock !== null && <StockLine label="Closing stock" amount={s.stock.closing} />}
          {s.stock !== null && <StockLine label="Opening stock" amount={s.stock.opening} />}
          {cost.map((sec) => <SectionRows key={sec.key} section={sec} natural="Dr" />)}
          <ResultLine label={gross ? "Gross loss" : "Gross profit"} amount={s.grossProfit} loss={gross} />
          {other.map((sec) => <SectionRows key={sec.key} section={sec} natural={CREDIT.includes(sec.key) ? "Cr" : "Dr"} />)}
          <ResultLine label={s.netIsLoss ? "Net loss" : "Net profit"} amount={s.netProfit} loss={s.netIsLoss} emphasis />
        </tbody>
      </ReportTable>
      {s.stockMissing !== null && <StockNote missing={s.stockMissing} many={s.companyIds.length > 1} />}
    </ReportPanel>
  );
}

export function ProfitLossTable({ result }: { result: ProfitLossResult }) {
  const many = result.statements.length > 1;
  const left = [result.cancelledCount > 0 ? `${n(result.cancelledCount)} cancelled` : "", result.optionalCount > 0 ? `${n(result.optionalCount)} optional` : ""].filter(Boolean);
  return (
    <div className="space-y-4">
      <ReportFigures figures={result.statements.flatMap((s) => {
        const suffix = many ? ` (${s.currency})` : "";
        const sales = s.sections.find((x) => x.key === "sales");
        return [
          { key: `${s.currency}-net`, label: `${s.netIsLoss ? "Net loss" : "Net profit"}${suffix}`, value: absText(s.netProfit), currency: s.currency, note: s.stockMissing ? "Opening and closing stock not counted" : undefined },
          { key: `${s.currency}-gross`, label: `${s.grossProfit.startsWith("-") ? "Gross loss" : "Gross profit"}${suffix}`, value: absText(s.grossProfit), currency: s.currency },
          ...(sales ? [{ key: `${s.currency}-sales`, label: `${sales.label}${suffix}`, ...sidedFigure(sales.total, "Cr"), currency: s.currency }] : []),
        ];
      })} />
      {result.statements.map((s, i) => <Statement key={s.currency} s={s} many={many} order={4 + i} />)}
      <div className="space-y-1 text-xs text-muted-foreground">
        <p>Income is shown as credit and expense as debit; an amount marked Dr or Cr is on the other side.</p>
        {left.length > 0 && <p>{left.join(" and ")} voucher{result.cancelledCount + result.optionalCount === 1 ? "" : "s"} in the period {result.cancelledCount + result.optionalCount === 1 ? "is" : "are"} left out of every figure.</p>}
      </div>
    </div>
  );
}

function Side({ title, sections, natural, total, totalLabel, order }: { title: string; sections: StatementSection[]; natural: "Dr" | "Cr"; total: string; totalLabel: string; order: number }) {
  const shown = sections.filter((x) => x.rows.length > 0 || !/^0+\.0+$/.test(x.total));
  return (
    <ReportPanel title={title} order={order}>
      <ReportTable label={title} width="">
        <tbody>
          {shown.length === 0 && (
            <tr>
              <td className={cn(TD, "text-muted-foreground")} colSpan={2}>Nothing on this side.</td>
            </tr>
          )}
          {shown.map((sec) => <SectionRows key={sec.key} section={sec} natural={natural} />)}
        </tbody>
        <tfoot>
          <tr className={TOTAL}>
            <th scope="row" className={cn(TD, "text-left")}>{totalLabel}</th>
            <td className={cn(TD, NUM)}>{sided(total, natural)}</td>
          </tr>
        </tfoot>
      </ReportTable>
    </ReportPanel>
  );
}

function Sheet({ s, many }: { s: BalanceSheetStatement; many: boolean }) {
  return (
    <section aria-label={`Balance sheet (${s.currency})`} className="space-y-4">
      {many && <h2 className="text-xl font-bold tracking-tight">{s.currency}</h2>}
      {!s.balanced && (
        <Notice role="note" className="print:px-0 print:text-foreground!">
          <strong>{many ? `${s.currency}: ` : ""}Assets and liabilities do not agree.</strong> Difference{" "}
          <span className="num font-semibold">{formatDecimal(absText(s.difference))}</span>, {s.difference.startsWith("-") ? "more on the liabilities side" : "more on the assets side"}. It is shown as it is, not forced to balance.
        </Notice>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2 print:grid-cols-2">
        <Side order={3} title="Liabilities" sections={s.liabilities} natural="Cr" total={s.totalLiabilities} totalLabel="Total liabilities" />
        <Side order={4} title="Assets" sections={s.assets} natural="Dr" total={s.totalAssets} totalLabel="Total assets" />
      </div>
    </section>
  );
}

export function BalanceSheetTable({ result }: { result: BalanceSheetResult }) {
  const many = result.statements.length > 1;
  return (
    <div className="space-y-4">
      <ReportFigures figures={result.statements.flatMap((s) => {
        const suffix = many ? ` (${s.currency})` : "";
        return [
          { key: `${s.currency}-assets`, label: `Total assets${suffix}`, ...sidedFigure(s.totalAssets, "Dr"), currency: s.currency },
          { key: `${s.currency}-liabilities`, label: `Total liabilities${suffix}`, ...sidedFigure(s.totalLiabilities, "Cr"), currency: s.currency },
          { key: `${s.currency}-diff`, label: `Difference${suffix}`, value: absText(s.difference), currency: s.currency, note: s.balanced ? "Both sides agree" : s.difference.startsWith("-") ? "More on the liabilities side" : "More on the assets side" },
        ];
      })} />
      {result.statements.map((s) => <Sheet key={s.currency} s={s} many={many} />)}
      <div className="space-y-1 text-xs text-muted-foreground">
        <p role="note">Profit for the period is not carried into capital here.</p>
        <p>Current balances as of the last sync. Assets are shown as debit and liabilities as credit; an amount marked Dr or Cr is on the other side.</p>
      </div>
    </div>
  );
}

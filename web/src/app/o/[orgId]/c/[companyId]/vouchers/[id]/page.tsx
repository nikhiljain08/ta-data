import Link from "next/link";
import { listContext, loadDetail } from "@/lib/local/data";
import { orNotFound } from "@/lib/local/lists";
import { formatTallyDate } from "@/lib/local/time";

type Entry = { id: string; ledger_name: string; amount: string; is_deemed_positive: boolean };
type Inv = { id: string; stock_item_name: string; quantity: string; rate: string; amount: string; godown_name: string };
type Gst = { id: string; hsn_code: string; gst_type: string; taxable_value: string; igst_amount: string; cgst_amount: string; sgst_amount: string };

export default async function VoucherDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string; companyId: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id } = await params;
  const c = await listContext(params, searchParams, [], "vouchers");
  const d = orNotFound(await loadDetail("voucher", c.scope, id));
  const v = d.row as { company_id: string | number; voucher_number: string; voucher_type: string; date: string; party_ledger: string; narration: string; is_cancelled: boolean };
  const cid = String(v.company_id);
  const ledgerEntries = (d.lists.ledgerEntries ?? []) as unknown as Entry[];
  const inventoryEntries = (d.lists.inventoryEntries ?? []) as unknown as Inv[];
  const gst = (d.lists.gst ?? []) as unknown as Gst[];
  const money = (n: number) => c.money(cid, n);
  const bal = d.balance ?? { debit: "0", credit: "0", difference: "0", balanced: true };
  const t = { debit: Number(bal.debit), credit: Number(bal.credit), balanced: bal.balanced };
  const lbase = `/o/${c.orgId}/c/${c.companyId}/ledgers`;
  const th = "px-3 py-2 font-medium";

  return (
    <div className="p-6 space-y-5">
      <Link href={c.base} className="text-xs text-muted-foreground hover:underline">Back to vouchers</Link>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-lg font-semibold text-foreground">
            {v.voucher_number} {v.is_cancelled && <span className="text-sm text-danger">Cancelled</span>}
          </h1>
          <p className="text-sm text-muted-foreground">{[v.voucher_type, formatTallyDate(v.date), v.party_ledger, c.nameOf(cid)].filter(Boolean).join(" · ")}</p>
          {v.narration && <p className="mt-1 text-xs italic text-muted-foreground">{v.narration}</p>}
        </div>
        <div className="text-right">
          <p className="text-xs text-muted-foreground">Total amount</p>
          <p className="text-lg font-semibold tabular-nums text-foreground">{money(t.debit)}</p>
        </div>
      </div>

      {!t.balanced && (
        <p role="alert" className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-sm text-danger">
          Not balanced: debit {money(t.debit)} and credit {money(t.credit)} differ by {money(Math.abs(t.debit - t.credit))}.
        </p>
      )}

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-foreground">Ledger entries</h2>
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr><th className={th}>Ledger</th><th className={`${th} text-right`}>Debit</th><th className={`${th} text-right`}>Credit</th></tr>
            </thead>
            <tbody>
              {ledgerEntries.map((e) => (
                <tr key={e.id} className="border-t border-border">
                  <td className="px-3 py-2"><Link href={`${lbase}?q=${encodeURIComponent(e.ledger_name)}`} className="hover:underline">{e.ledger_name}</Link></td>
                  <td className="px-3 py-2 text-right tabular-nums">{e.is_deemed_positive ? money(Math.abs(Number(e.amount))) : ""}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{e.is_deemed_positive ? "" : money(Math.abs(Number(e.amount)))}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border font-medium">
                <td className="px-3 py-2">Total</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(t.debit)}</td>
                <td className="px-3 py-2 text-right tabular-nums">{money(t.credit)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {inventoryEntries.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">Inventory entries</h2>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr><th className={th}>Item</th><th className={`${th} text-right`}>Qty</th><th className={`${th} text-right`}>Rate</th><th className={`${th} text-right`}>Amount</th><th className={th}>Godown</th></tr>
              </thead>
              <tbody>
                {inventoryEntries.map((e) => (
                  <tr key={e.id} className="border-t border-border">
                    <td className="px-3 py-2">{e.stock_item_name}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{Number(e.quantity)}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(Number(e.rate))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(Math.abs(Number(e.amount)))}</td>
                    <td className="px-3 py-2">{e.godown_name || "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {gst.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-foreground">GST details</h2>
          <div className="overflow-x-auto rounded-lg border border-border">
            <table className="w-full text-sm">
              <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
                <tr><th className={th}>HSN</th><th className={th}>Type</th><th className={`${th} text-right`}>Taxable</th><th className={`${th} text-right`}>IGST</th><th className={`${th} text-right`}>CGST</th><th className={`${th} text-right`}>SGST</th></tr>
              </thead>
              <tbody>
                {gst.map((g) => (
                  <tr key={g.id} className="border-t border-border">
                    <td className="px-3 py-2">{g.hsn_code || "-"}</td>
                    <td className="px-3 py-2">{g.gst_type || "-"}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(Number(g.taxable_value))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(Number(g.igst_amount))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(Number(g.cgst_amount))}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{money(Number(g.sgst_amount))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}

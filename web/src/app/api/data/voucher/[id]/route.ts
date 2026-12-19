export const dynamic = "force-dynamic";
import { agentCall } from "@/lib/local/client";
import { isoDate, num, str, type AgentRow } from "@/lib/local/adapt";
import { companyName, getCompanies, guard, json } from "@/lib/local/serve";

type D = { row: AgentRow; lists: Record<string, AgentRow[]>; balance: { debit: string } };

export const GET = guard(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const d = await agentCall<D | null>("detail", { kind: "voucher", company: "all", id: num(id) });
  if (!d) return json({ error: "Voucher not found" }, 404);
  const v = d.row;
  const vid = num(id);
  return json({
    id: vid, company_name: companyName(await getCompanies(), v.company_id), voucher_number: str(v.voucher_number), voucher_type: str(v.voucher_type), date: isoDate(v.date),
    party_ledger: str(v.party_ledger), narration: str(v.narration), is_invoice: v.is_invoice === true, is_cancelled: v.is_cancelled === true, is_optional: v.is_optional === true,
    guid: str(v.guid), alter_id: num(v.alter_id), synced_at: str(v.synced_at),
    ledger_entries: (d.lists.ledgerEntries ?? []).map((e) => ({ id: num(e.id), voucher_id: vid, ledger_name: str(e.ledger_name), is_deemed_positive: e.is_deemed_positive === true, amount: num(e.amount) })),
    inventory_entries: (d.lists.inventoryEntries ?? []).map((e) => ({ id: num(e.id), voucher_id: vid, stock_item_name: str(e.stock_item_name), is_deemed_positive: e.is_deemed_positive === true, quantity: num(e.quantity), rate: num(e.rate), amount: num(e.amount), godown_name: str(e.godown_name) })),
    gst_details: (d.lists.gst ?? []).map((g) => ({ id: num(g.id), voucher_id: vid, hsn_code: str(g.hsn_code), gst_type: str(g.gst_type), taxable_value: num(g.taxable_value), igst_amount: num(g.igst_amount), cgst_amount: num(g.cgst_amount), sgst_amount: num(g.sgst_amount) })),
    total_amount: num(d.balance.debit),
  });
});

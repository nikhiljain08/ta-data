import { isoDate, num, str, type AgentRow } from "./adapt";

type Balance = { debit: string; credit: string; difference: string; balanced: boolean };
type VoucherPayload = { row: AgentRow; lists: Record<string, AgentRow[]>; balance: Balance };
type LedgerPayload = { row: AgentRow; lists: Record<string, AgentRow[]>; voucherCount?: number };

// Old numeric fields stay (the voucher list panel reads them); the *_text fields carry the exact decimal strings.
export function adaptVoucher(d: VoucherPayload, id: number, company: string) {
  const v = d.row;
  return {
    id, company_name: company, voucher_number: str(v.voucher_number), voucher_type: str(v.voucher_type), date: isoDate(v.date), date_raw: str(v.date),
    party_ledger: str(v.party_ledger), narration: str(v.narration), is_invoice: v.is_invoice === true, is_cancelled: v.is_cancelled === true, is_optional: v.is_optional === true,
    guid: str(v.guid), alter_id: num(v.alter_id), synced_at: str(v.synced_at),
    ledger_entries: (d.lists.ledgerEntries ?? []).map((e) => ({ id: num(e.id), voucher_id: id, ledger_name: str(e.ledger_name), is_deemed_positive: e.is_deemed_positive === true, amount: num(e.amount), amount_text: str(e.amount) })),
    inventory_entries: (d.lists.inventoryEntries ?? []).map((e) => ({ id: num(e.id), voucher_id: id, stock_item_name: str(e.stock_item_name), is_deemed_positive: e.is_deemed_positive === true, quantity: num(e.quantity), rate: num(e.rate), amount: num(e.amount), quantity_text: str(e.quantity), rate_text: str(e.rate), amount_text: str(e.amount), godown_name: str(e.godown_name) })),
    gst_details: (d.lists.gst ?? []).map((g) => ({ id: num(g.id), voucher_id: id, hsn_code: str(g.hsn_code), gst_type: str(g.gst_type), taxable_value: num(g.taxable_value), igst_amount: num(g.igst_amount), cgst_amount: num(g.cgst_amount), sgst_amount: num(g.sgst_amount), taxable_text: str(g.taxable_value), igst_text: str(g.igst_amount), cgst_text: str(g.cgst_amount), sgst_text: str(g.sgst_amount) })),
    total_amount: num(d.balance.debit),
    balance: { debit: str(d.balance.debit), credit: str(d.balance.credit), difference: str(d.balance.difference), balanced: d.balance.balanced === true },
  };
}

export function adaptLedger(d: LedgerPayload, company: string) {
  const r = d.row;
  return {
    ...r,
    company_name: company,
    closing_balance: num(r.closing_balance), opening_balance: num(r.opening_balance),
    closing_balance_text: str(r.closing_balance), opening_balance_text: str(r.opening_balance),
    is_deemed_positive: num(r.closing_balance) < 0,
    address: Array.isArray(r.address) ? (r.address as string[]) : typeof r.address === "string" && r.address !== "" ? [r.address] : [],
    guid: str(r.guid),
    voucher_count: d.voucherCount ?? 0,
    recent_vouchers: (d.lists.recentVouchers ?? []).map((v) => ({
      id: num(v.id), number: str(v.voucher_number), type: str(v.voucher_type), date_raw: str(v.date), party: str(v.party_ledger),
      amount_text: str(v.amount), side: v.is_deemed_positive === true ? ("Dr" as const) : ("Cr" as const), is_cancelled: v.is_cancelled === true,
    })),
  };
}

export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall } from "@/lib/local/client";
import { isoDate, num, str, type AgentRow } from "@/lib/local/adapt";
import { companyName, guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope, companies } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = (await listAll("purchase-orders", scope, { cap: 300 })).filter((o) => o.is_cancelled !== true);
  const items = await Promise.all(rows.map(async (o) => {
    const d = await agentCall<{ lists: { items?: AgentRow[] } } | null>("detail", { kind: "purchase-order", company: scope, id: num(o.id) });
    return (d?.lists.items ?? []).map((i) => ({ id: num(i.id), po_id: num(o.id), stock_item_name: str(i.stock_item_name), quantity: num(i.quantity), billed_qty: num(i.billed_qty), rate: num(i.rate), amount: num(i.amount), godown_name: str(i.godown_name) }));
  }));
  return json(rows.map((o, k) => ({
    id: num(o.id), company_name: companyName(companies, o.company_id), voucher_number: str(o.voucher_number), date: isoDate(o.date), party_ledger: str(o.party_ledger),
    narration: str(o.narration), order_due_date: isoDate(o.order_due_date), is_cancelled: false, is_optional: o.is_optional === true, guid: "", alter_id: 0, synced_at: "",
    items: items[k], total_amount: num(o.amount),
  })));
});

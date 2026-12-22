export const dynamic = "force-dynamic";
import { agentCall } from "@/lib/local/client";
import { num, type AgentRow } from "@/lib/local/adapt";
import { adaptVoucher } from "@/lib/local/detail-adapt";
import { companyName, getCompanies, guard, json } from "@/lib/local/serve";

type D = { row: AgentRow; lists: Record<string, AgentRow[]>; balance: { debit: string; credit: string; difference: string; balanced: boolean } };

export const GET = guard(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const d = await agentCall<D | null>("detail", { kind: "voucher", company: "all", id: num(id) });
  if (!d) return json({ error: "Voucher not found" }, 404);
  return json(adaptVoucher(d, num(id), companyName(await getCompanies(), d.row.company_id)));
});

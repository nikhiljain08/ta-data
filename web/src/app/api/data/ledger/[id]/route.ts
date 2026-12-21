export const dynamic = "force-dynamic";
import { agentCall } from "@/lib/local/client";
import { num, type AgentRow } from "@/lib/local/adapt";
import { adaptLedger } from "@/lib/local/detail-adapt";
import { companyName, getCompanies, guard, json } from "@/lib/local/serve";

export const GET = guard(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const d = await agentCall<{ row: AgentRow; lists: Record<string, AgentRow[]>; voucherCount?: number } | null>("detail", { kind: "ledger", company: "all", id: num(id) });
  if (!d) return json({ error: "Ledger not found" }, 404);
  return json(adaptLedger(d, companyName(await getCompanies(), d.row.company_id)));
});

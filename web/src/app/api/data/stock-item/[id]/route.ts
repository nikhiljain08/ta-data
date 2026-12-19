export const dynamic = "force-dynamic";
import { agentCall } from "@/lib/local/client";
import { num, type AgentRow } from "@/lib/local/adapt";
import { companyName, getCompanies, guard, json } from "@/lib/local/serve";

export const GET = guard(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const d = await agentCall<{ row: AgentRow } | null>("detail", { kind: "stock-item", company: "all", id: num(id) });
  if (!d) return json({ error: "Stock item not found" }, 404);
  const r = d.row;
  const n = (k: string) => num(r[k]);
  return json({ ...r, company_name: companyName(await getCompanies(), r.company_id), opening_balance: n("opening_balance"), opening_rate: n("opening_rate"), opening_value: n("opening_value"), closing_balance: n("closing_balance"), closing_rate: n("closing_rate"), closing_value: n("closing_value") });
});

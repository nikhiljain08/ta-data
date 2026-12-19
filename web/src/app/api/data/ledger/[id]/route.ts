export const dynamic = "force-dynamic";
import { agentCall } from "@/lib/local/client";
import { num, str, type AgentRow } from "@/lib/local/adapt";
import { companyName, getCompanies, guard, json } from "@/lib/local/serve";

export const GET = guard(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const d = await agentCall<{ row: AgentRow } | null>("detail", { kind: "ledger", company: "all", id: num(id) });
  if (!d) return json({ error: "Ledger not found" }, 404);
  const r = d.row;
  return json({ ...r, company_name: companyName(await getCompanies(), r.company_id), closing_balance: num(r.closing_balance), opening_balance: num(r.opening_balance), is_deemed_positive: num(r.closing_balance) < 0, address: Array.isArray(r.address) ? (r.address as string[]) : typeof r.address === "string" && r.address !== "" ? [r.address] : [], guid: str(r.guid) });
});

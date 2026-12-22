export const dynamic = "force-dynamic";
import { agentCall } from "@/lib/local/client";
import { num, type AgentRow } from "@/lib/local/adapt";
import { adaptPoDetail } from "@/lib/local/po-adapt";
import { guard, json } from "@/lib/local/serve";

export const GET = guard(async (_req: Request, { params }: { params: Promise<{ id: string }> }) => {
  const { id } = await params;
  const d = await agentCall<{ row: AgentRow; lists: Record<string, AgentRow[]> } | null>("detail", { kind: "purchase-order", company: "all", id: num(id) });
  if (!d) return json({ error: "Purchase order not found" }, 404);
  return json(adaptPoDetail(d));
});

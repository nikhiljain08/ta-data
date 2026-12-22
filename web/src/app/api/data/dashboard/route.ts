export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { str } from "@/lib/local/adapt";
import { agentCall } from "@/lib/local/client";
import { guard, json, scopeOf } from "@/lib/local/serve";
import { syncData } from "@/lib/local/sync";
import type { DashboardData, PartyBalance } from "@/lib/domain-types";
import type { OutstandingResult, OutstandingSide } from "@/lib/reports/types";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json(null);
  // The Outstanding report knows the group tree, so a party in a sub-group of Sundry Debtors counts, as it does in the overview's total.
  const top = async (side: OutstandingSide): Promise<PartyBalance[]> =>
    (await agentCall<OutstandingResult>("report", { kind: "outstanding", company: scope, side, page: 0, pageSize: 5 })).rows
      .filter((r) => r.is_advance !== true)
      .map((r) => ({ id: Number(r.id), name: str(r.name), balance: str(r.balance), currency: str(r.currency) || "INR" }));
  const [sync, topCustomers, topSuppliers] = await Promise.all([syncData(scope), top("receivable"), top("payable")]);
  const data: DashboardData = { entityCounts: sync.counts, topCustomers, topSuppliers };
  return json(data);
});

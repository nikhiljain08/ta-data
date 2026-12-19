export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall } from "@/lib/local/client";
import { num } from "@/lib/local/adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

type Kpi = { companies: { sales: string; receivable: string; payable: string; cashBank: string }[] };

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json(null);
  const k = await agentCall<Kpi>("kpis", { company: scope });
  const sum = (f: "sales" | "receivable" | "payable" | "cashBank") => k.companies.reduce((t, c) => t + num(c[f]), 0);
  const parties = async (q: string) => (await listAll("ledgers", scope, { q, cap: 5000 })).filter((r) => String(r.parent).includes(q.replace("Sundry ", "")) && num(r.balance) > 0).length;
  return json({
    // The financial year to date (the agent has no month-to-date figure); the pages label it as revenue.
    revenueMTD: sum("sales"), revenueYoY: 0, cashBalance: sum("cashBank"), cashMoM: 0,
    receivables: sum("receivable"), receivableParties: await parties("Sundry Debtors"),
    payables: sum("payable"), payableParties: await parties("Sundry Creditors"),
  });
});

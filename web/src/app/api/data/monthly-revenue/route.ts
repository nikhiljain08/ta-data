export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall } from "@/lib/local/client";
import { num } from "@/lib/local/adapt";
import { guard, json, scopeOf } from "@/lib/local/serve";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = await agentCall<{ month: string; sales: string; purchases: string }[]>("monthly", { company: scope });
  const by = new Map<string, { revenue: number; expenses: number }>();
  for (const r of rows) {
    const m = by.get(r.month) ?? { revenue: 0, expenses: 0 };
    m.revenue += num(r.sales);
    m.expenses += num(r.purchases);
    by.set(r.month, m);
  }
  return json([...by.entries()].sort().map(([m, v]) => ({ month: `${MONTHS[Number(m.slice(4)) - 1]} ${m.slice(2, 4)}`, revenue: v.revenue, expenses: v.expenses, profit: v.revenue - v.expenses })));
});

export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall } from "@/lib/local/client";
import { guard, json, scopeOf } from "@/lib/local/serve";

// Exact sum in integer ten-thousandths; only the final chart value becomes a number.
const SCALE = 4;
function scaled(v: string): bigint {
  const m = /^(-?)(\d+)(?:\.(\d+))?$/.exec(v.trim());
  if (!m) return 0n;
  const n = BigInt(m[2]! + (m[3] ?? "").padEnd(SCALE, "0").slice(0, SCALE));
  return m[1] ? -n : n;
}
const plot = (n: bigint): number => Number(n) / 10 ** SCALE;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = await agentCall<{ month: string; sales: string; purchases: string }[]>("monthly", { company: scope });
  const by = new Map<string, { revenue: bigint; expenses: bigint }>();
  for (const r of rows) {
    const m = by.get(r.month) ?? { revenue: 0n, expenses: 0n };
    m.revenue += scaled(r.sales);
    m.expenses += scaled(r.purchases);
    by.set(r.month, m);
  }
  return json([...by.entries()].sort().map(([m, v]) => ({ month: `${MONTHS[Number(m.slice(4)) - 1]} ${m.slice(2, 4)}`, revenue: plot(v.revenue), expenses: plot(v.expenses), profit: plot(v.revenue - v.expenses) })));
});

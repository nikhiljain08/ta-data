export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { num, str } from "@/lib/local/adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = (await listAll("ledgers", scope, { q: "Sundry Debtors", sort: "balance", dir: "desc", cap: 1000 })).filter((r) => str(r.parent).includes("Debtors"));
  return json(rows.map((r) => {
    const outstanding = Math.max(num(r.balance), 0);
    return {
      id: str(r.id), name: str(r.name), city: str(r.state), state: str(r.state), gstin: str(r.gstin), outstanding, creditLimit: 0, oldestDue: 0, lastTxn: "",
      status: (outstanding > 1000000 ? "critical" : outstanding > 0 ? "overdue" : "current") as "critical" | "overdue" | "current",
      ytdSales: 0, avgDays: 0, aging: { "0-30": outstanding, "31-60": 0, "61-90": 0, "90+": 0 },
    };
  }));
});

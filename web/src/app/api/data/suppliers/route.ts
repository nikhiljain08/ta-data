export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { num, str } from "@/lib/local/adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = (await listAll("ledgers", scope, { q: "Sundry Creditors", sort: "balance", dir: "desc", cap: 1000 })).filter((r) => str(r.parent).includes("Creditors"));
  return json(rows.map((r) => {
    const outstanding = Math.max(num(r.balance), 0);
    return {
      id: str(r.id), name: str(r.name), city: str(r.state), gstin: str(r.gstin), outstanding, dueDate: "", daysUntilDue: 0, lastPurchase: "", ytdPurchases: 0,
      status: (outstanding > 0 ? "due" : "ok") as "due" | "ok",
    };
  }));
});

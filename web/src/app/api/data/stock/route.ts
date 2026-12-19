export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { num, str } from "@/lib/local/adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = await listAll("stock-items", scope, { cap: 5000 });
  return json(rows.map((s) => {
    const qty = num(s.closing_balance);
    return { id: str(s.id), name: str(s.name), group: str(s.parent), qty, unit: str(s.base_units) || "Nos", reorderLevel: 0, rate: num(s.closing_rate), value: num(s.closing_value), status: (qty <= 0 ? "low" : qty <= 10 ? "adequate" : "good") as "good" | "adequate" | "low" };
  }));
});

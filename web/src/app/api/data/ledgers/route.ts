export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { num, str } from "@/lib/local/adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = await listAll("ledgers", scope, { sort: "parent", cap: 5000 });
  return json(rows.map((l) => {
    const raw = num(l.closing_balance);
    // Tally exports a debit balance as a negative number (D64).
    const balType: "Dr" | "Cr" = raw < 0 ? "Dr" : "Cr";
    const balance = Math.abs(raw);
    return { id: str(l.id), name: str(l.name), group: str(l.parent), debit: balType === "Dr" ? balance : 0, credit: balType === "Cr" ? balance : 0, balance, balType, city: str(l.state) || "—", gstin: str(l.gstin) || "—" };
  }));
});

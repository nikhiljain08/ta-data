export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { adaptStockRow } from "@/lib/local/stock-adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  return json((await listAll("stock-items", scope, { sort: "name", dir: "asc", cap: 5000 })).map(adaptStockRow));
});

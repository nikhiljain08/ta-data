export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { adaptPoRow } from "@/lib/local/po-adapt";
import { PO_ROW_CAP } from "@/lib/local/po-adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  return json((await listAll("purchase-orders", scope, { sort: "date", dir: "desc", cap: PO_ROW_CAP })).map(adaptPoRow));
});

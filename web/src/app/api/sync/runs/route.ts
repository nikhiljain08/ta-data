export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { guard, json, scopeOf } from "@/lib/local/serve";
import { syncData } from "@/lib/local/sync";

export const GET = guard(async (req: NextRequest) => {
  const { scope, companies } = await scopeOf(req);
  if (scope === null) return json([]);
  const p = req.nextUrl.searchParams;
  const entity = p.get("entity_type"), status = p.get("status");
  const limit = Math.min(Number(p.get("limit") ?? "100"), 500);
  return json((await syncData(scope, companies)).runs.filter((r) => (!entity || r.entity_type === entity) && (!status || r.status === status)).slice(0, limit));
});

export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { guard, json, scopeOf } from "@/lib/local/serve";
import { syncData } from "@/lib/local/sync";

export const GET = guard(async (req: NextRequest) => {
  const { scope, companies } = await scopeOf(req);
  if (scope === null) return json(null);
  return json((await syncData(scope, companies)).health);
});

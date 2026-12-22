export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { agentCall } from "@/lib/local/client";
import { guard, json, scopeOf } from "@/lib/local/serve";
import type { KpiResult } from "@/lib/kpi-types";

// Passes the agent's roll-ups through unchanged: money stays decimal text and currencies stay separate.
export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json(null);
  return json(await agentCall<KpiResult>("kpis", { company: scope }));
});

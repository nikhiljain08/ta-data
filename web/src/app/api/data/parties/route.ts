export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { adaptParty } from "@/lib/local/party-adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const kind = req.nextUrl.searchParams.get("kind");
  if (kind !== "customers" && kind !== "suppliers") return json({ error: "kind must be customers or suppliers" }, 400);
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  return json((await listAll(kind, scope, { sort: "name", dir: "asc", cap: 5000 })).map(adaptParty));
});

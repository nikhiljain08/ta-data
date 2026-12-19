export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { num, str } from "@/lib/local/adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";
import { syncData } from "@/lib/local/sync";

export const GET = guard(async (req: NextRequest) => {
  const { scope, companies } = await scopeOf(req);
  if (scope === null) return json(null);
  const s = await syncData(scope, companies);
  const top = async (q: string, key: string) =>
    (await listAll("ledgers", scope, { q, sort: "balance", dir: "desc", cap: 200 }))
      .filter((r) => str(r.parent).includes(key) && num(r.balance) > 0).slice(0, 5)
      .map((r) => ({ name: str(r.name), balance: num(r.balance), state: str(r.state), gstin: str(r.gstin) }));
  const c = s.counts;
  return json({
    syncHealth: s.health,
    entityCounts: { companies: companies.length, ledgers: c.ledgers ?? 0, vouchers: c.vouchers ?? 0, purchase_orders: c.purchase_orders ?? 0, stock_items: c.stock_items ?? 0, stock_groups: c.stock_groups ?? 0, ledger_groups: c.ledger_groups ?? 0, godowns: c.godowns ?? 0, units: c.units ?? 0, voucher_types: c.voucher_types ?? 0 },
    recentVersions: [], recentSyncRuns: s.runs.slice(0, 20),
    topCustomers: await top("Sundry Debtors", "Debtors"), topSuppliers: await top("Sundry Creditors", "Creditors"),
  });
});

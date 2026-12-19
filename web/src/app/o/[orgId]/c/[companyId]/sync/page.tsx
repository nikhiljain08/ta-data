import { SyncHealth, type HealthAgent, type HealthCompany, type HealthRun } from "@/components/sync-health";
import { createV2Client } from "@/lib/supabase/server";
import { requireOrg } from "@/lib/v2/access";

export default async function SyncPage({ params }: { params: Promise<{ orgId: string; companyId: string }> }) {
  const { orgId, companyId } = await params;
  await requireOrg(orgId);
  const db = await createV2Client();

  let cq = db.from("company_status").select("company_id, name, status, last_sync_at").eq("org_id", orgId).order("name");
  if (companyId !== "all") cq = cq.eq("company_id", companyId);
  const [companies, agents] = await Promise.all([
    cq,
    db.from("agents").select("id, device_name, version, last_seen_at").eq("org_id", orgId).order("device_name"),
  ]);
  if (companies.error || agents.error) throw new Error("Could not load sync health");

  const ids = (companies.data ?? []).map((c) => c.company_id);
  let runs: HealthRun[] = [];
  if (ids.length > 0) {
    const r = await db
      .from("sync_runs")
      .select("id, company_id, entity, started_at, finished_at, records, status, error")
      .in("company_id", ids)
      .order("started_at", { ascending: false })
      .limit(50);
    if (r.error) throw new Error("Could not load sync runs");
    runs = r.data ?? [];
  }

  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Sync health</h1>
      <SyncHealth
        now={new Date()}
        companies={(companies.data ?? []) as HealthCompany[]}
        agents={(agents.data ?? []) as HealthAgent[]}
        runs={runs}
      />
    </div>
  );
}

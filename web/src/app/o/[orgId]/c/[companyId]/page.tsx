import { OverviewContent, type OverviewData } from "@/components/overview-content";
import { createV2Client } from "@/lib/supabase/server";
import { requireOrg } from "@/lib/v2/access";
import { getCompanies, getKpis } from "@/lib/v2/queries";

export default async function OverviewPage({ params }: { params: Promise<{ orgId: string; companyId: string }> }) {
  const { orgId, companyId } = await params;
  const { org } = await requireOrg(orgId);

  async function load(): Promise<OverviewData> {
    const supabase = await createV2Client();
    // One org_kpis call; names and the computer chip come from small separate reads.
    const [kpis, companies, agents] = await Promise.all([
      getKpis(supabase, orgId, companyId),
      getCompanies(supabase, orgId),
      supabase
        .from("agents")
        .select("device_name, last_seen_at")
        .eq("org_id", orgId)
        .order("last_seen_at", { ascending: false, nullsFirst: false })
        .limit(1),
    ]);
    if (agents.error) throw new Error("Could not load computers");
    return { kpis, companies, agent: agents.data?.[0] ?? null };
  }

  return <OverviewContent orgId={orgId} companyId={companyId} role={org.role} now={new Date()} load={load} />;
}

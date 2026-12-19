import { OverviewContent } from "@/components/overview-content";
import { getKpiRows } from "@/lib/local/data";

export default async function OverviewPage({ params }: { params: Promise<{ orgId: string; companyId: string }> }) {
  const { companyId } = await params;
  const kpis = await getKpiRows(companyId);
  return <OverviewContent companyId={companyId} now={new Date()} kpis={kpis} />;
}

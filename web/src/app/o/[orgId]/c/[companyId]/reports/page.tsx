import { ReportsContent } from "@/components/reports-content";
import { getKpiRows } from "@/lib/local/data";

export default async function ReportsPage({ params }: { params: Promise<{ orgId: string; companyId: string }> }) {
  const { companyId } = await params;
  return <ReportsContent kpis={await getKpiRows(companyId)} now={new Date()} />;
}

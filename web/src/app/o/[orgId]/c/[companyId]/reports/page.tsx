import { ReportsContent } from "@/components/reports-content";
import { createV2Client } from "@/lib/supabase/server";
import { requireOrg } from "@/lib/v2/access";
import { getCompanies, getKpis } from "@/lib/v2/queries";

export default async function ReportsPage({ params }: { params: Promise<{ orgId: string; companyId: string }> }) {
  const { orgId, companyId } = await params;
  await requireOrg(orgId);
  const db = await createV2Client();
  const [kpis, companies] = await Promise.all([getKpis(db, orgId, companyId), getCompanies(db, orgId)]);
  return <ReportsContent kpis={kpis} companies={companies} now={new Date()} />;
}

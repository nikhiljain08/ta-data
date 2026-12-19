import { SyncHealth, type SyncHealthData } from "@/components/sync-health";
import { agentCall } from "@/lib/local/client";
import { parseScope } from "@/lib/local/adapt";

export default async function SyncPage({ params }: { params: Promise<{ orgId: string; companyId: string }> }) {
  const { companyId } = await params;
  const scope = parseScope(companyId);
  const data = await agentCall<SyncHealthData>("sync-health");
  const companies = scope === "all" || scope === null ? data.companies : data.companies.filter((c) => c.companyId === scope);
  const errors = scope === "all" || scope === null ? data.recentErrors : data.recentErrors.filter((e) => e.companyId === scope);
  return (
    <div className="p-6 space-y-3">
      <h1 className="text-lg font-semibold text-foreground">Sync health</h1>
      <SyncHealth now={new Date()} companies={companies} recentErrors={errors} />
    </div>
  );
}

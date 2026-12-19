import { notFound } from "next/navigation";
import { parseScope } from "@/lib/local/adapt";
import { getCompanies } from "@/lib/local/data";

export default async function CompanyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgId: string; companyId: string }>;
}) {
  const { companyId } = await params;
  const scope = parseScope(companyId);
  if (scope === null) notFound();
  if (scope !== "all" && !(await getCompanies()).some((c) => c.id === companyId)) notFound();
  return children;
}

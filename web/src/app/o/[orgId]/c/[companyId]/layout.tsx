import { requireCompany } from "@/lib/v2/access";

export default async function CompanyLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgId: string; companyId: string }>;
}) {
  const { orgId, companyId } = await params;
  await requireCompany(orgId, companyId);
  return children;
}

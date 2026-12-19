import { notFound } from "next/navigation";
import { OrgShell } from "@/components/org-shell";
import { getCompanies } from "@/lib/local/data";
import { ORG_ID } from "@/lib/local/types";

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  if (orgId !== ORG_ID) notFound();
  const companies = await getCompanies();
  return (
    <OrgShell orgId={orgId} companies={companies}>
      {children}
    </OrgShell>
  );
}

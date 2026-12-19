import { OrgShell } from "@/components/org-shell";
import { requireOrg } from "@/lib/v2/access";
import { createV2Client } from "@/lib/supabase/server";

export default async function OrgLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgId: string }>;
}) {
  const { orgId } = await params;
  const { session } = await requireOrg(orgId);

  const supabase = await createV2Client();
  const { data: companies, error } = await supabase
    .from("companies")
    .select("id, name")
    .eq("org_id", orgId)
    .order("name");
  if (error) throw new Error("Could not load companies");

  return (
    <OrgShell
      orgId={orgId}
      orgs={session.orgs.map((o) => ({ id: o.id, name: o.name }))}
      companies={companies ?? []}
      email={session.email}
    >
      {children}
    </OrgShell>
  );
}

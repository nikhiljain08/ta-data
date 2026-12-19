import { createV2Client } from "@/lib/supabase/server";
import { requireOrg } from "./access";
import { parseListParams } from "./lists";
import { getCompanies, type CompanyOption } from "./queries";

// Shared set-up for the list and detail pages. The layout has already checked the org and company;
// the org check here is cheap and keeps each page safe if it is ever mounted elsewhere.
export async function listContext(
  params: Promise<{ orgId: string; companyId: string }>,
  searchParams: Promise<Record<string, string | string[] | undefined>> | undefined,
  sortable: string[],
  section: string
) {
  const { orgId, companyId } = await params;
  await requireOrg(orgId);
  const sp = searchParams ? await searchParams : {};
  const db = await createV2Client();
  const companies = new Map<string, CompanyOption>((await getCompanies(db, orgId)).map((c) => [c.id, c]));
  return {
    orgId,
    companyId,
    db,
    p: parseListParams(sp, sortable),
    companies,
    showCompany: companyId === "all",
    base: `/o/${orgId}/c/${companyId}/${section}`,
    currencyOf: (id: string) => companies.get(id)?.currency ?? "INR",
    nameOf: (id: string) => companies.get(id)?.name ?? "Unknown company",
  };
}

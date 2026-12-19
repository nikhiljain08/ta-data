import { notFound } from "next/navigation";
import { createV2Client } from "@/lib/supabase/server";
import { isUuid } from "./routing";
import { getSession } from "./session";

// A missing id, another user's id and a malformed id all end in the same notFound(), so the
// response never says whether an id exists.
export async function requireOrg(orgId: string) {
  const session = await getSession();
  const org = isUuid(orgId) ? session.orgs.find((o) => o.id === orgId) : undefined;
  if (!org) notFound();
  return { session, org };
}

export async function requireCompany(orgId: string, companyId: string) {
  await requireOrg(orgId);
  if (companyId === "all") return null;
  if (!isUuid(companyId)) notFound();
  const supabase = await createV2Client();
  const { data, error } = await supabase
    .from("companies")
    .select("id, name")
    .eq("org_id", orgId)
    .eq("id", companyId)
    .maybeSingle();
  if (error) throw new Error("Could not load the company");
  if (!data) notFound();
  return data;
}

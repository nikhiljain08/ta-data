import type { DatabaseV2 } from "@/lib/supabase/types";

export type KpiRow = DatabaseV2["public"]["Functions"]["org_kpis"]["Returns"][number];
export type CompanyOption = { id: string; name: string; currency: string };

type Result<T> = PromiseLike<{ data: T | null; error: { message: string } | null }>;

// Thin on purpose: callers pass the real supabase client, tests pass a small fake.
export async function getKpis(
  db: { rpc(fn: "org_kpis", args: { p_org: string; p_company: string | null }): Result<KpiRow[]> },
  orgId: string,
  companyId: string | "all"
): Promise<KpiRow[]> {
  const { data, error } = await db.rpc("org_kpis", {
    p_org: orgId,
    p_company: companyId === "all" ? null : companyId,
  });
  if (error || !data) throw new Error("Could not load KPIs");
  return data;
}

type CompanyQuery = {
  select(cols: string): {
    eq(col: string, v: string): { order(col: string): Result<CompanyOption[]> };
  };
};

// `db` is typed loosely: the full supabase-js builder type is too deep for tsc to compare structurally.
export async function getCompanies(db: { from(t: "companies"): unknown }, orgId: string): Promise<CompanyOption[]> {
  const { data, error } = await (db.from("companies") as CompanyQuery).select("id, name, currency").eq("org_id", orgId).order("name");
  if (error || !data) throw new Error("Could not load companies");
  return data;
}

import { notFound } from "next/navigation";
import { agentCall } from "./client";
import { parseScope, toCompanyOptions, toKpiRows, toRow, type AgentCompany, type AgentKpiCompany, type AgentList, type AgentRow } from "./adapt";
import { formatAmount } from "./overview";
import { parseListParams, type ListParams } from "./lists";
import { ORG_ID, type CompanyOption, type KpiRow } from "./types";

export const getCompanies = async (): Promise<CompanyOption[]> => toCompanyOptions(await agentCall<AgentCompany[]>("companies"));

export async function getKpiRows(companyId: string): Promise<KpiRow[]> {
  const company = parseScope(companyId);
  if (company === null) notFound();
  const r = await agentCall<{ companies: AgentKpiCompany[] }>("kpis", { company });
  return toKpiRows(r.companies);
}

// Shared set-up for the list and detail pages.
export async function listContext(
  params: Promise<{ orgId: string; companyId: string }>,
  searchParams: Promise<Record<string, string | string[] | undefined>> | undefined,
  sortable: string[],
  section: string
) {
  const { orgId, companyId } = await params;
  const scope = parseScope(companyId);
  if (orgId !== ORG_ID || scope === null) notFound();
  const sp = searchParams ? await searchParams : {};
  const companies = new Map((await getCompanies()).map((c) => [c.id, c]));
  return {
    orgId,
    companyId,
    scope,
    p: parseListParams(sp, sortable),
    showCompany: companyId === "all",
    base: `/o/${orgId}/c/${companyId}/${section}`,
    currencyOf: (id: string) => companies.get(id)?.currency ?? "INR",
    nameOf: (id: string) => companies.get(id)?.name ?? "Unknown company",
    money: (id: string, n: number | string) => formatAmount(Number(n), companies.get(id)?.currency ?? "INR"),
  };
}

export type ListKind = "ledgers" | "vouchers" | "stock-items" | "purchase-orders";

export async function loadList<T extends { id: string; company_id: string }>(
  kind: ListKind,
  scope: number | "all",
  p: ListParams
): Promise<{ rows: T[]; total: number }> {
  const r = await agentCall<AgentList>("list", {
    kind,
    company: scope,
    page: p.page,
    q: p.q,
    ...(p.sort ? { sort: p.sort, dir: p.dir } : {}),
  });
  return { rows: r.rows.map((x) => toRow<T>(x)), total: r.total };
}

export type DetailKind = "voucher" | "ledger" | "stock-item" | "purchase-order";
export type Detail = {
  row: AgentRow;
  lists: Record<string, AgentRow[]>;
  balance?: { debit: string; credit: string; difference: string; balanced: boolean };
  voucherCount?: number;
};

export async function loadDetail(kind: DetailKind, scope: number | "all", id: string): Promise<Detail | null> {
  if (!/^\d{1,12}$/.test(id)) return null;
  return agentCall<Detail | null>("detail", { kind, company: scope, id: Number(id) });
}

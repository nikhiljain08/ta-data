"use client";

import { useQuery } from "@tanstack/react-query";
import { useCompanyContext } from "@/contexts/company-context";

export interface Company {
  id: string;
  name: string;
  initials: string;
  color: string;
  lastSync: string;
  /** ISO time of the last sync that carried data; null = never. */
  lastSyncAt?: string | null;
  hasData?: boolean;
  booksFrom: string;
}

export interface MonthlyRevenue {
  month: string;
  revenue: number;
  expenses: number;
  profit: number;
}

async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(`/w${url}`);
  // An error must reach the page: an empty list here would read as "no data".
  if (!res.ok) throw new Error(`request failed (${res.status})`);
  return res.json();
}

function withCompany(endpoint: string, company: string | null): string {
  if (!company) return endpoint;
  return `${endpoint}?company=${encodeURIComponent(company)}`;
}

export function useCompanies() {
  return useQuery({
    queryKey: ["companies"],
    queryFn: () => fetcher<Company[]>("/api/data/companies"),
    staleTime: 120_000, // matches server-side cache window in /api/data/companies
    gcTime: 600_000,
  });
}

export function useKpiGroups() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["kpi-groups", companyName],
    queryFn: () => fetcher<import("@/lib/kpi-types").KpiResult | null>(withCompany("/api/data/kpi-groups", companyName)),
    staleTime: 60_000,
  });
}

/** Every company's figures, whatever company is picked in the sidebar. */
export function useAllCompanyKpis() {
  return useQuery({
    queryKey: ["kpi-groups", null],
    queryFn: () => fetcher<import("@/lib/kpi-types").KpiResult | null>("/api/data/kpi-groups"),
    staleTime: 60_000,
  });
}

export function useMonthlyRevenue() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["monthly-revenue", companyName],
    queryFn: () => fetcher<MonthlyRevenue[]>(withCompany("/api/data/monthly-revenue", companyName)),
    staleTime: 60_000,
  });
}

/** Monthly series and ratios worked out by the agent (report kind analytics). */
export function useAnalyticsReport() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["analytics-report", companyName],
    queryFn: () => fetcher<import("@/lib/reports/types").AnalyticsResult>(withCompany("/api/data/reports/analytics", companyName)),
    staleTime: 60_000,
  });
}

export function useDashboard() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["dashboard", companyName],
    queryFn: () => fetcher<import("@/lib/domain-types").DashboardData>(withCompany("/api/data/dashboard", companyName)),
    staleTime: 30_000,
  });
}

export function useSyncRuns(params?: { entityType?: string; status?: string; limit?: number; all?: boolean }) {
  const picked = useCompanyContext().companyName;
  const companyName = params?.all ? null : picked;
  return useQuery({
    queryKey: ["sync-runs", companyName, params],
    queryFn: () => {
      const q = new URLSearchParams();
      if (companyName) q.set("company", companyName);
      if (params?.entityType) q.set("entity_type", params.entityType);
      if (params?.status) q.set("status", params.status);
      if (params?.limit) q.set("limit", String(params.limit));
      return fetcher<import("@/lib/domain-types").SyncRun[]>(`/api/sync/runs?${q}`);
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

/** `all`: every company, whichever one is picked (the Sync Center). */
export function useSyncHealth({ all = false }: { all?: boolean } = {}) {
  const picked = useCompanyContext().companyName;
  const companyName = all ? null : picked;
  return useQuery({
    queryKey: ["sync-health", companyName],
    queryFn: () => fetcher<import("@/lib/domain-types").SyncHealth>(withCompany("/api/sync/health", companyName)),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

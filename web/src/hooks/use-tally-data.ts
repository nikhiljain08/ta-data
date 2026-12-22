"use client";

import { useQuery } from "@tanstack/react-query";
import { useCompanyContext } from "@/contexts/company-context";

export interface Company {
  id: string;
  name: string;
  initials: string;
  type: string;
  city: string;
  color: string;
  syncStatus: "live" | "delayed";
  lastSync: string;
  /** ISO time of the last sync that carried data; null = never. */
  lastSyncAt?: string | null;
  hasData?: boolean;
  revenue: number;
  profit: number;
  receivables: number;
  gstin: string;
  country: string;
  state: string;
  booksFrom: string;
  startingFrom: string;
  endingAt: string;
  alterId: number;
}

export interface Customer {
  id: string;
  name: string;
  city: string;
  state: string;
  gstin: string;
  outstanding: number;
  creditLimit: number;
  oldestDue: number;
  lastTxn: string;
  status: "critical" | "overdue" | "current";
  ytdSales: number;
  avgDays: number;
  aging: { "0-30": number; "31-60": number; "61-90": number; "90+": number };
}

export interface Supplier {
  id: string;
  name: string;
  city: string;
  gstin: string;
  outstanding: number;
  dueDate: string;
  daysUntilDue: number;
  lastPurchase: string;
  ytdPurchases: number;
  status: "ok" | "due" | "upcoming" | "overdue";
}

export interface Voucher {
  id: string;
  number: string;
  party: string;
  narration: string;
  type: "sales" | "purchase" | "receipt" | "payment" | "journal";
  amount: number;
  date: string;
  gst: string;
  entries: { ledger: string; type: string; amount: number }[];
}

export interface StockItem {
  id: string;
  name: string;
  group: string;
  qty: number;
  unit: string;
  reorderLevel: number;
  rate: number;
  value: number;
  status: "good" | "adequate" | "low";
}

export interface Ledger {
  id: string;
  name: string;
  group: string;
  debit: number;
  credit: number;
  balance: number;
  balType: "Dr" | "Cr";
  city: string;
  gstin: string;
}

export interface Kpis {
  revenueMTD: number;
  revenueYoY: number;
  cashBalance: number;
  cashMoM: number;
  receivables: number;
  receivableParties: number;
  payables: number;
  payableParties: number;
}

export interface MonthlyRevenue {
  month: string;
  revenue: number;
  expenses: number;
  profit: number;
}

export interface Analytics {
  hasData: boolean;
  hasBalanceSheet: boolean;
  // P&L
  sales: number;
  directIncome: number;
  indirectInc: number;
  totalIncome: number;
  purchases: number;
  directExp: number;
  indirectExp: number;
  cogs: number;
  grossProfit: number;
  netProfit: number;
  grossMargin: number;
  netMargin: number;
  // Balance Sheet
  currentAssets: number;
  fixedAssets: number;
  investments: number;
  totalAssets: number;
  currentLiab: number;
  longTermLoans: number;
  totalLiab: number;
  capital: number;
  receivables: number;
  payables: number;
  bankBalance: number;
  // Ratios
  currentRatio: number;
  debtEquity: number;
  roe: number;
  receivDays: number;
  payableDays: number;
  // Breakdown
  expBreakdown: { name: string; amount: number; pct: number }[];
}

async function fetcher<T>(url: string): Promise<T> {
  const res = await fetch(`/w${url}`);
  if (!res.ok) return [] as unknown as T;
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

export function useCustomers() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["customers", companyName],
    queryFn: () => fetcher<Customer[]>(withCompany("/api/data/customers", companyName)),
    staleTime: 30_000,
  });
}

export function useSuppliers() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["suppliers", companyName],
    queryFn: () => fetcher<Supplier[]>(withCompany("/api/data/suppliers", companyName)),
    staleTime: 30_000,
  });
}

export function useVouchers() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["vouchers", companyName],
    queryFn: () => fetcher<Voucher[]>(withCompany("/api/data/vouchers", companyName)),
    staleTime: 30_000,
  });
}

export function useStock() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["stock", companyName],
    queryFn: () => fetcher<StockItem[]>(withCompany("/api/data/stock", companyName)),
    staleTime: 30_000,
  });
}

export function useLedgers() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["ledgers", companyName],
    queryFn: () => fetcher<Ledger[]>(withCompany("/api/data/ledgers", companyName)),
    staleTime: 30_000,
  });
}

export function useKpis() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["kpis", companyName],
    queryFn: () => fetcher<Kpis>(withCompany("/api/data/kpis", companyName)),
    staleTime: 60_000,
  });
}

export function useParties(kind: "customers" | "suppliers") {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["parties", kind, companyName],
    queryFn: () => fetcher<import("@/lib/local/party-adapt").PartyRow[]>(`/api/data/parties?kind=${kind}${companyName ? `&company=${encodeURIComponent(companyName)}` : ""}`),
    staleTime: 60_000,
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

export function useMonthlyRevenue() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["monthly-revenue", companyName],
    queryFn: () => fetcher<MonthlyRevenue[]>(withCompany("/api/data/monthly-revenue", companyName)),
    staleTime: 60_000,
  });
}

export function useAnalytics() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["analytics", companyName],
    queryFn: () => fetcher<Analytics>(withCompany("/api/data/analytics", companyName)),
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

export function useSyncRuns(params?: { entityType?: string; status?: string; limit?: number }) {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["sync-runs", companyName, params],
    queryFn: () => {
      let url = withCompany("/api/sync/runs", companyName);
      if (params?.entityType) url += `&entity_type=${encodeURIComponent(params.entityType)}`;
      if (params?.status) url += `&status=${encodeURIComponent(params.status)}`;
      if (params?.limit) url += `&limit=${params.limit}`;
      return fetcher<import("@/lib/domain-types").SyncRun[]>(url);
    },
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function useSyncHealth() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["sync-health", companyName],
    queryFn: () => fetcher<import("@/lib/domain-types").SyncHealth>(withCompany("/api/sync/health", companyName)),
    staleTime: 15_000,
    refetchInterval: 30_000,
  });
}

export function useEntityVersions(params?: { entityType?: string; guid?: string; entityName?: string; limit?: number }) {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["versions", companyName, params],
    queryFn: () => {
      let url = withCompany("/api/versions", companyName);
      if (params?.entityType) url += `&entity_type=${encodeURIComponent(params.entityType)}`;
      if (params?.guid) url += `&guid=${encodeURIComponent(params.guid)}`;
      if (params?.entityName) url += `&entity_name=${encodeURIComponent(params.entityName)}`;
      if (params?.limit) url += `&limit=${params.limit}`;
      return fetcher<import("@/lib/domain-types").EntityVersion[]>(url);
    },
    staleTime: 60_000,
    enabled: Boolean(params?.guid || params?.entityName || params?.entityType),
  });
}

export function useRawArchive(params?: { entityType?: string; guid?: string; entityName?: string }) {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["raw", companyName, params],
    queryFn: () => {
      let url = withCompany("/api/raw", companyName);
      if (params?.entityType) url += `&entity_type=${encodeURIComponent(params.entityType)}`;
      if (params?.guid) url += `&guid=${encodeURIComponent(params.guid)}`;
      if (params?.entityName) url += `&entity_name=${encodeURIComponent(params.entityName)}`;
      return fetcher<import("@/lib/domain-types").RawArchive | import("@/lib/domain-types").RawArchive[]>(url);
    },
    staleTime: 60_000,
    enabled: Boolean(params?.guid || params?.entityName),
  });
}

export function useVoucherTypes() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["voucher-types", companyName],
    queryFn: () => fetcher<import("@/lib/domain-types").VoucherType[]>(withCompany("/api/data/voucher-types", companyName)),
    staleTime: 120_000, // matches server-side cache window in /api/data/voucher-types
    gcTime: 600_000,
  });
}

export function useUnits() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["units", companyName],
    queryFn: () => fetcher<import("@/lib/domain-types").Unit[]>(withCompany("/api/data/units", companyName)),
    staleTime: 120_000, // matches server-side cache window in /api/data/units
    gcTime: 600_000,
  });
}

export function usePurchaseOrders() {
  const { companyName } = useCompanyContext();
  return useQuery({
    queryKey: ["purchase-orders", companyName],
    queryFn: () => fetcher<import("@/lib/domain-types").PurchaseOrder[]>(withCompany("/api/data/purchase-orders", companyName)),
    staleTime: 30_000, // matches server-side cache window in /api/data/purchase-orders
  });
}

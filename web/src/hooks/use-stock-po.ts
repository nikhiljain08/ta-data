"use client";

import { useQuery } from "@tanstack/react-query";
import { useCompanyContext } from "@/contexts/company-context";
import type { StockRow, StockDetail } from "@/lib/local/stock-adapt";
import type { PoRow, PoDetail } from "@/lib/local/po-adapt";

class NotFound extends Error {}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(`/w${url}`);
  if (res.status === 404) throw new NotFound();
  if (!res.ok) throw new Error(`Request failed (${res.status})`);
  return res.json();
}

const scoped = (path: string, company: string | null) => (company ? `${path}?company=${encodeURIComponent(company)}` : path);

export function useStockItems() {
  const { companyName } = useCompanyContext();
  return useQuery({ queryKey: ["stock-items", companyName], queryFn: () => get<StockRow[]>(scoped("/api/data/stock-items", companyName)), staleTime: 60_000 });
}

export function usePurchaseOrderRows() {
  const { companyName } = useCompanyContext();
  return useQuery({ queryKey: ["purchase-order-rows", companyName], queryFn: () => get<PoRow[]>(scoped("/api/data/purchase-order-rows", companyName)), staleTime: 60_000 });
}

/** null = the agent does not have it (404); other failures throw so the page shows an error. */
export function useStockItemDetail(id: string) {
  return useQuery({ queryKey: ["stock-item-detail", id], queryFn: () => get<StockDetail>(`/api/data/stock-item/${id}`).catch((e) => (e instanceof NotFound ? null : Promise.reject(e))) });
}

export function usePurchaseOrderDetail(id: string) {
  return useQuery({ queryKey: ["purchase-order-detail", id], queryFn: () => get<PoDetail>(`/api/data/purchase-order/${id}`).catch((e) => (e instanceof NotFound ? null : Promise.reject(e))) });
}

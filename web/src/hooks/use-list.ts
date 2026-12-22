"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useCompanyContext } from "@/contexts/company-context";
import type { ListOut, ListKindName } from "@/lib/local/list-route";

/** Builds the query string of the list route; the same string, minus paging, is the CSV link. */
export function listQuery(companyName: string | null, search: string, o: { csv?: boolean } = {}): string {
  const p = new URLSearchParams(search);
  if (companyName) p.set("company", companyName);
  if (o.csv) {
    p.delete("page");
    p.delete("pageSize");
    p.set("format", "csv");
  }
  return p.toString();
}

export function useList(kind: ListKindName, search: string) {
  const { companyName } = useCompanyContext();
  const qs = listQuery(companyName, search);
  const query = useQuery({
    queryKey: ["list", kind, qs],
    queryFn: async (): Promise<ListOut> => {
      const res = await fetch(`/w/api/data/list/${kind}?${qs}`);
      if (!res.ok) throw new Error(`The list could not be read (${res.status})`);
      return res.json() as Promise<ListOut>;
    },
    placeholderData: keepPreviousData,
    staleTime: 15_000,
  });
  return { ...query, companyName, exportHref: `/w/api/data/list/${kind}?${listQuery(companyName, search, { csv: true })}` };
}

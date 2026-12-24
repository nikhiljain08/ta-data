"use client";

import { useKpiGroups, useSyncHealth } from "@/hooks/use-tally-data";
import { needsAttention, type AttentionItem } from "@/lib/needs-attention";

/** What the user should look at for the picked company. undefined = not read yet. */
export function useAttention(): AttentionItem[] | undefined {
  const { data: kpi } = useKpiGroups();
  const { data: health, isError } = useSyncHealth();
  const failed = isError && !health;
  if (!kpi || (!health && !failed)) return undefined;
  return needsAttention({ companies: kpi.companies, health: health ?? null, healthFailed: failed });
}

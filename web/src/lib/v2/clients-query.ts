import type { SupabaseClient } from "@supabase/supabase-js";
import type { DatabaseV2 } from "@/lib/supabase/types";
import { ATTENTION_ORDER, PAGE_SIZE, planPage, type StatusCounts } from "./clients";
import type { ClientRow } from "@/components/clients-table";
import type { Role } from "./status";

const COLS =
  "org_id, org_name, companies, agents_total, agents_online, last_seen_at, last_sync_at, status";

// Per page: six head-count queries (they also feed the summary line for the whole set) and
// one ranged query per status the page overlaps. Never a query per row.
export async function loadClients(
  supabase: SupabaseClient<DatabaseV2>,
  roles: Map<string, Role>,
  page: number
): Promise<{ rows: ClientRow[]; counts: StatusCounts }> {
  const countResults = await Promise.all(
    ATTENTION_ORDER.map((status) =>
      supabase.from("client_status").select("org_id", { count: "exact", head: true }).eq("status", status)
    )
  );
  const counts = {} as StatusCounts;
  ATTENTION_ORDER.forEach((status, i) => {
    if (countResults[i].error) throw new Error("Could not load clients");
    counts[status] = countResults[i].count ?? 0;
  });

  const segments = planPage(counts, page, PAGE_SIZE);
  const parts = await Promise.all(
    segments.map((s) =>
      supabase
        .from("client_status")
        .select(COLS)
        .eq("status", s.status)
        .order("org_name")
        .order("org_id")
        .range(s.from, s.to)
    )
  );
  const rows: ClientRow[] = [];
  for (const part of parts) {
    if (part.error) throw new Error("Could not load clients");
    for (const r of part.data ?? []) {
      const role = roles.get(r.org_id);
      if (role) rows.push({ ...r, role });
    }
  }
  return { rows, counts };
}

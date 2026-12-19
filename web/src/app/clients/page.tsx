import { createV2Client } from "@/lib/supabase/server";
import { getSession } from "@/lib/v2/session";
import { ClientsTable } from "@/components/clients-table";
import { PAGE_SIZE, summaryLine, totalClients } from "@/lib/v2/clients";
import { loadClients } from "@/lib/v2/clients-query";

export default async function ClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: raw } = await searchParams;
  const parsed = Number.parseInt(raw ?? "1", 10);
  const page = Number.isFinite(parsed) && parsed > 0 ? Math.min(parsed, 100_000) - 1 : 0;

  const session = await getSession();
  const roles = new Map(session.orgs.map((o) => [o.id, o.role]));
  const supabase = await createV2Client();
  const { rows, counts } = await loadClients(supabase, roles, page);

  return (
    <div className="h-full overflow-auto p-6 max-w-5xl">
      <h1 className="text-lg font-semibold text-foreground mb-3">Clients</h1>
      <ClientsTable
        rows={rows}
        total={totalClients(counts)}
        page={page}
        pageSize={PAGE_SIZE}
        summary={summaryLine(counts)}
        now={new Date()}
        installerUrl={process.env.NEXT_PUBLIC_INSTALLER_URL || undefined}
      />
    </div>
  );
}

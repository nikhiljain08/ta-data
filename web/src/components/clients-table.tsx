"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { AddComputerDialog, type AddComputerProps } from "@/components/add-computer-dialog";
import { canManageComputers, type ClientStatus, type Role, type Tone } from "@/lib/v2/status";
import { clientChip, computerLabel, lastSyncLabel } from "@/lib/v2/clients";

export type ClientRow = {
  org_id: string;
  org_name: string;
  companies: number;
  agents_total: number;
  agents_online: number;
  last_seen_at: string | null;
  last_sync_at: string | null;
  status: ClientStatus;
  role: Role;
};

const TONE: Record<Tone, string> = {
  ok: "bg-emerald-500/10 text-emerald-600",
  warn: "bg-amber-500/10 text-amber-600",
  bad: "bg-danger/10 text-danger",
  info: "bg-muted text-muted-foreground",
};

export function ClientsTable({
  rows,
  total,
  page,
  pageSize,
  summary,
  now,
  installerUrl,
  requestCode,
  listAgentIds,
}: {
  rows: ClientRow[];
  total: number;
  page: number;
  pageSize: number;
  summary: string;
  now: Date;
  installerUrl?: string;
  requestCode?: AddComputerProps["requestCode"];
  listAgentIds?: AddComputerProps["listAgentIds"];
}) {
  const first = page * pageSize + 1;
  const last = page * pageSize + rows.length;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">{summary}</p>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-border p-6 text-sm text-muted-foreground">
          No clients yet. Create an organisation to get started.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Client</th>
                <th className="px-3 py-2 font-medium">Companies</th>
                <th className="px-3 py-2 font-medium">Computer</th>
                <th className="px-3 py-2 font-medium">Last sync</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const chip = clientChip(r, now);
                return (
                  <tr key={r.org_id} className="border-t border-border">
                    <td className="px-3 py-2">
                      <Link href={`/o/${r.org_id}`} className="font-medium text-foreground hover:underline">
                        {r.org_name}
                      </Link>
                    </td>
                    <td className="px-3 py-2 tabular-nums">{r.companies}</td>
                    <td className="px-3 py-2">{computerLabel(r)}</td>
                    <td className="px-3 py-2">{lastSyncLabel(r.last_sync_at, now)}</td>
                    <td className="px-3 py-2">
                      <span
                        data-chip
                        data-tone={chip.tone}
                        className={cn("inline-block rounded-full px-2 py-0.5 text-xs", TONE[chip.tone])}
                      >
                        {chip.text}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <AddComputerDialog
                        orgId={r.org_id}
                        orgName={r.org_name}
                        canCreate={canManageComputers(r.role)}
                        installerUrl={installerUrl}
                        requestCode={requestCode}
                        listAgentIds={listAgentIds}
                      />
                      {r.agents_total === 0 && canManageComputers(r.role) && (
                        <Link
                          href={`/o/${r.org_id}/settings/downloads`}
                          className="ml-2 text-xs text-primary hover:underline"
                        >
                          Get the agent
                        </Link>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span>{rows.length === 0 ? `0 of ${total}` : `Showing ${first} to ${last} of ${total}`}</span>
        <span className="flex gap-3">
          {page > 0 && (
            <Link href={`/clients?page=${page}`} className="text-primary hover:underline">
              Previous
            </Link>
          )}
          {last < total && (
            <Link href={`/clients?page=${page + 2}`} className="text-primary hover:underline">
              Next
            </Link>
          )}
        </span>
      </div>
    </div>
  );
}

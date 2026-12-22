"use client";

import { useState } from "react";
import { ChevronRight } from "lucide-react";
import { SyncAdvanced } from "@/components/agent/sync-advanced";
import { SyncAgentSection } from "@/components/agent/sync-panels";
import { PageHeader } from "@/components/ui/page-header";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { StateBlock } from "@/components/ui/state-block";
import { useSyncHealth } from "@/hooks/use-tally-data";

export default function SyncCenterPage() {
  const { data: health, isError } = useSyncHealth({ all: true });
  const [open, setOpen] = useState(false);
  return (
    <div className="mx-auto min-h-full w-full max-w-4xl space-y-4 px-4 py-6 md:px-6">
      <PageHeader title="Sync Center" subtitle="Is the data here up to date with Tally?" actions={<ReadOnlyBadge />} />
      {isError && !health && <StateBlock kind="error" title="The sync history could not be read" hint="Is TallySync running? This page tries again by itself." />}
      <SyncAgentSection health={health} />
      <details className="group rounded-xl border border-border bg-card" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
          <ChevronRight aria-hidden className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-90" />
          Advanced
          <span className="font-normal text-muted-foreground">Reading history and requests to Tally, for support</span>
        </summary>
        {/* Mounted only when opened: the log asks the agent every few seconds. */}
        {open && <SyncAdvanced checkpoints={health?.checkpoints ?? []} />}
      </details>
    </div>
  );
}

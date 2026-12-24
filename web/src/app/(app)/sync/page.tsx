"use client";

import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { SyncAdvanced } from "@/components/agent/sync-advanced";
import { SyncAgentSection } from "@/components/agent/sync-panels";
import { PageHeader } from "@/components/ui/page-header";
import { PanelHeader } from "@/components/ui/panel";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { StateBlock } from "@/components/ui/state-block";
import { useSyncHealth } from "@/hooks/use-tally-data";

export default function SyncCenterPage() {
  const { data: health, isError } = useSyncHealth({ all: true });
  const [open, setOpen] = useState(false);
  return (
    <div className="min-h-full space-y-4 px-4 pb-8 pt-4 md:pl-3 md:pr-7">
      <PageHeader kicker="TallySync" title="Sync Center" subtitle="Is the data here up to date with Tally?" actions={<ReadOnlyBadge />} />
      {isError && !health && <StateBlock kind="error" title="The sync history could not be read" hint="Is TallySync running? This page tries again by itself." />}
      <SyncAgentSection health={health} />
      <details className="group rounded-3xl bg-card p-5" onToggle={(e) => setOpen(e.currentTarget.open)}>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-full [&::-webkit-details-marker]:hidden">
          <PanelHeader title="Advanced" note="Reading history and requests to Tally, for support" />
          <span aria-hidden className="flex size-10 shrink-0 items-center justify-center rounded-full bg-surface text-foreground transition-colors group-hover:bg-ink group-hover:text-ink-foreground"><ChevronDown className="size-4 transition-transform group-open:rotate-180" /></span>
        </summary>
        {/* Mounted only when opened: the log asks the agent every few seconds. */}
        {open && <SyncAdvanced checkpoints={health?.checkpoints ?? []} />}
      </details>
    </div>
  );
}

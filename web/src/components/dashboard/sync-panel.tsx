import Link from "next/link";
import { PulseRings } from "@/components/charts/pulse-rings";
import { CountUpNumber } from "@/components/ui/count-up";
import { buttonVariants } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { formatAgo } from "@/lib/format/date";
import type { ShellState } from "@/lib/shell-state";

const TEXT: Record<ShellState, { title: string; body: string }> = {
  ok: { title: "Your books match the last sync with Tally", body: "New entries in Tally show up here by themselves." },
  syncing: { title: "Reading new entries from Tally now", body: "Figures may be partial until this ends." },
  stale: { title: "These figures may be out of date", body: "Open Tally on the computer to bring in new entries." },
  "tally-off": { title: "Tally is not open", body: "You see the data of the last sync. Open Tally to bring in new entries." },
  "never-synced": { title: "Nothing synced yet", body: "Start the first sync in Sync Center." },
};

/** The heartbeat of the books: it beats while Tally can be read. */
export function SyncPanel({ state, failing = false, lastSyncAt, vouchers, order, className }: { state: ShellState | null; failing?: boolean; lastSyncAt: string | null | undefined; vouchers: number | undefined; order?: number; className?: string }) {
  // A failed run hides behind "ok" when an older one brought data.
  const t = failing && state === "ok" ? { title: "The last sync did not finish", body: "Some new entries may be missing. See what went wrong in Sync Center." } : state ? TEXT[state] : { title: "Checking Tally", body: "" };
  return (
    <Panel order={order} className={className}>
      <div className="flex h-full flex-wrap items-center gap-5">
        <div className="flex min-w-32 flex-1 flex-col items-start gap-2.5 self-stretch">
          <h2 className="text-[21px] font-bold leading-tight tracking-tight">{t.title}</h2>
          <p className="text-sm leading-relaxed text-muted-foreground">{t.body}{lastSyncAt ? ` Last sync: ${formatAgo(lastSyncAt)}.` : ""}</p>
          <p className="mt-auto pt-3"><Link href="/sync" className={buttonVariants({ size: "lg" })}>Sync Center</Link></p>
        </div>
        <PulseRings live={state === "syncing" || (state === "ok" && !failing)} className="mx-auto">
          {vouchers === undefined ? <span className="text-sm font-semibold">Counting</span> : <><span className="text-2xl font-extrabold tracking-tight"><CountUpNumber value={vouchers} /></span><span className="text-[13px] font-semibold">vouchers</span></>}
        </PulseRings>
      </div>
    </Panel>
  );
}

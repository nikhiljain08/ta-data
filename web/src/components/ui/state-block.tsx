import type { ReactNode } from "react";
import { AlertTriangle, CloudOff, Clock, Inbox, Loader2, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

export type StateKind = "loading" | "empty" | "never-synced" | "syncing" | "stale" | "tally-off" | "error";

const DEFAULTS: Record<StateKind, { title: string; hint: string; icon: typeof Inbox }> = {
  loading: { title: "Loading", hint: "", icon: Loader2 },
  empty: { title: "Nothing here yet", hint: "Nothing matches. Try changing the filters or the period.", icon: Inbox },
  "never-synced": { title: "Not synced yet", hint: "Open Tally and start a sync from Sync Center.", icon: Clock },
  syncing: { title: "First sync is running", hint: "This can take a while. You can keep using the site.", icon: RefreshCw },
  stale: { title: "Data may be out of date", hint: "The last sync was a while ago. Open Tally to refresh.", icon: Clock },
  "tally-off": { title: "Tally is not open", hint: "You can still read saved data. Open Tally to get new data.", icon: CloudOff },
  error: { title: "Something went wrong", hint: "Try again. If it keeps happening, check Sync Center.", icon: AlertTriangle },
};

interface StateBlockProps {
  kind: StateKind;
  title?: string;
  hint?: string;
  action?: ReactNode;
  className?: string;
}

export function StateBlock({ kind, title, hint, action, className }: StateBlockProps) {
  const d = DEFAULTS[kind];
  const Icon = d.icon;
  const spin = kind === "loading" || kind === "syncing";
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={cn("flex flex-col items-center gap-2 rounded-xl border border-dashed border-border px-6 py-10 text-center", className)}
    >
      <Icon aria-hidden className={cn("h-6 w-6 text-muted-foreground", spin && "motion-safe:animate-spin")} />
      <p className="text-sm font-medium text-foreground">{title ?? d.title}</p>
      {(hint ?? d.hint) && <p className="max-w-sm text-xs text-muted-foreground">{hint ?? d.hint}</p>}
      {action}
    </div>
  );
}

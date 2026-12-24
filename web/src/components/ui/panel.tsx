import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PanelProps {
  children: ReactNode;
  className?: string;
  /** Place in the page's entrance; leave out for no entrance. */
  order?: number;
  /** Names the panel for a screen reader when it has no PanelHeader title. */
  label?: string;
  /** "iris" is the one loud tile of a page. */
  tone?: "plain" | "iris";
}

/** The tinted box every page is built from. */
export function Panel({ children, className, order, label, tone = "plain" }: PanelProps) {
  return (
    <section
      aria-label={label}
      style={order === undefined ? undefined : ({ "--i": order } as CSSProperties)}
      className={cn("relative min-w-0 rounded-3xl p-5", tone === "iris" ? "bg-iris text-white shadow-[0_14px_28px_rgb(75_67_219/0.25)]" : "bg-card text-card-foreground", order !== undefined && "rise", className)}
    >
      {children}
    </section>
  );
}

/** A panel's title with the iris marker; `action` sits at the right end. */
export function PanelHeader({ title, note, action, id, className }: { title: ReactNode; note?: ReactNode; action?: ReactNode; id?: string; className?: string }) {
  return (
    <div className={cn("flex min-h-8 items-center justify-between gap-3", className)}>
      <div className="min-w-0">
        <h2 id={id} className="flex items-center gap-2.5 text-[15px] font-bold tracking-tight text-foreground">
          <span aria-hidden className="size-[11px] shrink-0 rounded-[3px] bg-iris" />
          {title}
        </h2>
        {note && <p className="mt-1 text-xs text-muted-foreground">{note}</p>}
      </div>
      {action}
    </div>
  );
}

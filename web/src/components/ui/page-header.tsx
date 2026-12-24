import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  title: string;
  /** The light line over the title. */
  kicker?: string;
  subtitle?: string;
  actions?: ReactNode;
  freshness?: ReactNode;
  className?: string;
}

/** Two lines set as one: where you are in light, the page in bold. */
export function PageHeader({ title, kicker = "Company books", subtitle, actions, freshness, className }: PageHeaderProps) {
  return (
    <header className={cn("mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3", className)}>
      <div className="min-w-0">
        <p className="text-2xl font-light leading-tight tracking-[-0.03em] text-muted-foreground md:text-[34px]">{kicker}</p>
        <h1 className="break-words text-2xl font-bold leading-tight tracking-[-0.03em] text-foreground md:text-[34px]">{title}</h1>
        {subtitle && <p className="mt-1.5 text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {(freshness || actions) && <div className="flex flex-wrap items-center gap-2.5">{freshness}{actions}</div>}
    </header>
  );
}

"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Menu, RefreshCw, Upload } from "lucide-react";
import { useAgentState } from "@/components/agent-panel";
import { CommandPalette } from "@/components/command-palette";
import { AttentionMenu } from "@/components/shell/attention-menu";
import { CompanySwitcher } from "@/components/shell/company-switcher";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { useShellState } from "@/components/shell-status";
import { useMobileNav } from "@/components/sidebar";
import { crumbs } from "@/lib/nav";
import { cn } from "@/lib/utils";

const ROUND = "flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full border border-border bg-background text-foreground transition-colors hover:bg-ink hover:text-ink-foreground [&_svg]:size-[18px]";

export function Topbar() {
  const { toggle } = useMobileNav();
  const { state } = useShellState();
  const { data: agent } = useAgentState();
  return (
    <header className="flex shrink-0 items-center gap-2 bg-background px-4 py-3 md:gap-2.5 md:pl-3 md:pr-7 print:hidden">
      <button type="button" onClick={toggle} aria-label="Open navigation" className={cn(ROUND, "md:hidden")}><Menu aria-hidden /></button>
      {agent?.remote !== true && <Link href="/import" aria-label="Import from Excel" title="Import from Excel" className={cn(ROUND, "max-lg:hidden")}><Upload aria-hidden /></Link>}
      <Link href="/sync" aria-label={state === "syncing" ? "Sync Center, syncing now" : "Sync Center"} title="Sync Center" className={cn(ROUND, "max-lg:hidden")}><RefreshCw aria-hidden className={cn(state === "syncing" && "motion-safe:animate-spin")} /></Link>
      <CompanySwitcher />
      <div className="flex-1" />
      <CommandPalette />
      <AttentionMenu />
      <ThemeToggle className={cn(ROUND, "max-sm:hidden")} />
    </header>
  );
}

/** Only where there is a list or a page to go back to; elsewhere the title already says it all. */
export function Breadcrumbs() {
  const trail = crumbs(usePathname());
  if (trail.length < 3) return null;
  return (
    <nav aria-label="Breadcrumb" className="px-4 pt-1 md:pl-3 md:pr-7 print:hidden">
      <ol className="flex items-center gap-1.5 text-sm font-semibold">
        {trail.map((c, i) => (
          <li key={c.label} className="flex min-w-0 items-center gap-1.5">
            {i > 0 && <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />}
            {c.href === undefined ? <span aria-current="page" className="truncate">{c.label}</span> : <Link href={c.href} className="rounded text-muted-foreground hover:text-primary hover:underline">{c.label}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

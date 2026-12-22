"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { ChevronRight, Home, Menu, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncHealth } from "@/hooks/use-tally-data";
import { Freshness } from "@/components/ui/freshness";
import { useShellState } from "@/components/shell-status";
import { CommandPalette } from "@/components/command-palette";
import { crumbs } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { useMobileNav } from "@/components/sidebar";

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <button
      type="button"
      aria-label="Switch between light and dark"
      title="Switch between light and dark"
      onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
      className="flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-100 cursor-pointer"
    >
      <Sun className="h-4 w-4 dark:hidden" />
      <Moon className="h-4 w-4 hidden dark:block" />
    </button>
  );
}

function SyncButton() {
  const { isFetching } = useSyncHealth();
  const { state, lastSyncAt } = useShellState();
  return (
    <Link href="/sync" title="Open Sync Center" aria-busy={isFetching} className="cursor-pointer">
      <Freshness lastSyncAt={lastSyncAt} syncing={state === "syncing"} className="hover:bg-accent" />
    </Link>
  );
}

export function Topbar() {
  const pathname = usePathname();
  const { toggle } = useMobileNav();

  const trail = crumbs(pathname);

  return (
    <header className="print:hidden flex items-center h-12 px-3 md:px-4 border-b border-border bg-background/80 backdrop-blur-sm shrink-0 gap-2 md:gap-3">
      {/* Mobile hamburger */}
      <button
        onClick={toggle}
        className="md:hidden flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer shrink-0"
        aria-label="Open navigation"
      >
        <Menu className="h-4 w-4" />
      </button>

      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="min-w-0">
        <ol className="flex min-w-0 items-center gap-1.5 text-sm">
          {trail.map((c, i) => (
            <li key={c.label} className={cn("flex items-center gap-1.5", i === trail.length - 1 ? "min-w-0" : i > 0 ? "hidden shrink-0 sm:flex" : "shrink-0")}>
              {i > 0 && <ChevronRight aria-hidden className="h-3 w-3 shrink-0 text-muted-foreground" />}
              {c.href === undefined ? (
                <span aria-current="page" className="truncate font-medium text-foreground">{c.label}</span>
              ) : c.href === "/" ? (
                <Link href="/" aria-label={c.label} title={c.label} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground">
                  <Home aria-hidden className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <Link href={c.href} className="rounded text-muted-foreground hover:text-foreground hover:underline">{c.label}</Link>
              )}
            </li>
          ))}
        </ol>
      </nav>

      <div className="flex-1" />

      {/* Right actions */}
      <div className="flex items-center gap-2">
        <CommandPalette />
        <SyncButton />
        <ThemeToggle />
      </div>
    </header>
  );
}

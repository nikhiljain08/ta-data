"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  Bell,
  RefreshCw,
  ChevronRight,
  Sun,
  Moon,
  Menu,
  LayoutDashboard,
  BookOpen,
  Receipt,
  Users,
  Truck,
  Package,
  BarChart3,
  FileText,
  Sparkles,
  Settings,
  Building2,
  Home,
} from "lucide-react";
import { useTheme } from "next-themes";
import { cn } from "@/lib/utils";
import { formatRelativeTime } from "@/lib/data";
import { useSyncHealth } from "@/hooks/use-tally-data";
import { CommandPalette } from "@/components/command-palette";
import { useMobileNav } from "@/components/sidebar";
import { useState, useEffect } from "react";

const routeConfig: Record<string, { label: string; icon: React.ElementType }> = {
  "/": { label: "Dashboard", icon: LayoutDashboard },
  "/analytics": { label: "Analytics", icon: BarChart3 },
  "/ledgers": { label: "Ledgers", icon: BookOpen },
  "/vouchers": { label: "Vouchers", icon: Receipt },
  "/customers": { label: "Customers", icon: Users },
  "/suppliers": { label: "Suppliers", icon: Truck },
  "/stock": { label: "Stock", icon: Package },
  "/reports": { label: "Reports", icon: FileText },
  "/companies": { label: "Companies", icon: Building2 },
};

function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  return (
    <button
      onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
      className="flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-100 cursor-pointer"
    >
      <Sun className="h-4 w-4 dark:hidden" />
      <Moon className="h-4 w-4 hidden dark:block" />
    </button>
  );
}

const SYNC_DOT_COLOR: Record<string, string> = {
  healthy: "bg-success",
  degraded: "bg-warning",
  failing: "bg-danger",
  unknown: "bg-muted-foreground",
};

function SyncButton() {
  const { data: health, isFetching } = useSyncHealth();
  // Tick every 30s so the relative-time label ("2m ago" -> "3m ago")
  // stays fresh between actual data refetches.
  const [, forceTick] = useState(0);
  useEffect(() => {
    const id = setInterval(() => forceTick((t) => t + 1), 30_000);
    return () => clearInterval(id);
  }, []);

  const lastSyncedIso = health?.latestRun?.finished_at ?? health?.latestRun?.started_at ?? null;
  const label = isFetching ? "Checking…" : lastSyncedIso ? `Synced ${formatRelativeTime(lastSyncedIso)}` : "No sync yet";
  const dotColor = SYNC_DOT_COLOR[health?.status ?? "unknown"];

  return (
    <Link
      href="/sync"
      title="Open Sync Center"
      className="flex items-center gap-1.5 px-2.5 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-accent rounded-md border border-border transition-colors duration-100 cursor-pointer"
    >
      <motion.div animate={{ rotate: isFetching ? 360 : 0 }} transition={{ duration: 0.6, repeat: isFetching ? Infinity : 0, ease: "linear" }}>
        <RefreshCw className="h-3 w-3" />
      </motion.div>
      <span className="hidden sm:inline">{label}</span>
      <span className={cn("w-1.5 h-1.5 rounded-full shrink-0", dotColor)} />
    </Link>
  );
}

export function Topbar() {
  const pathname = usePathname();
  const { toggle } = useMobileNav();

  const currentRoute = Object.entries(routeConfig)
    .filter(([key]) => {
      if (key === "/") return pathname === "/";
      return pathname.startsWith(key);
    })
    .sort((a, b) => b[0].length - a[0].length)[0];

  const CurrentIcon = currentRoute?.[1]?.icon ?? Home;
  const currentLabel = currentRoute?.[1]?.label ?? "Home";

  return (
    <header className="flex items-center h-12 px-3 md:px-4 border-b border-border bg-background/80 backdrop-blur-sm shrink-0 gap-2 md:gap-3">
      {/* Mobile hamburger */}
      <button
        onClick={toggle}
        className="md:hidden flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors cursor-pointer shrink-0"
        aria-label="Open navigation"
      >
        <Menu className="h-4 w-4" />
      </button>

      {/* Breadcrumb */}
      <div className="flex items-center gap-1.5 text-sm min-w-0">
        <Home className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <ChevronRight className="h-3 w-3 text-muted-foreground shrink-0" />
        <CurrentIcon className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        <span className="text-foreground font-medium truncate">{currentLabel}</span>
      </div>

      <div className="flex-1" />

      {/* Right actions */}
      <div className="flex items-center gap-2">
        <CommandPalette />
        <SyncButton />
        <ThemeToggle />
        <button className="relative flex items-center justify-center w-8 h-8 rounded-md text-muted-foreground hover:text-foreground hover:bg-accent transition-colors duration-100 cursor-pointer">
          <Bell className="h-4 w-4" />
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-warning rounded-full" />
        </button>
      </div>
    </header>
  );
}

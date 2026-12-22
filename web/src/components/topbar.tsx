"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import {
  Bell,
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
  ShoppingCart,
  BarChart3,
  FileText,
  Sparkles,
  Settings,
  Building2,
  Home,
  Activity,
} from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncHealth } from "@/hooks/use-tally-data";
import { Freshness } from "@/components/ui/freshness";
import { useShellState } from "@/components/shell-status";
import { CommandPalette } from "@/components/command-palette";
import { useMobileNav } from "@/components/sidebar";

const routeConfig: Record<string, { label: string; icon: React.ElementType }> = {
  "/": { label: "Dashboard", icon: LayoutDashboard },
  "/analytics": { label: "Analytics", icon: BarChart3 },
  "/ledgers": { label: "Ledgers", icon: BookOpen },
  "/vouchers": { label: "Vouchers", icon: Receipt },
  "/voucher": { label: "Voucher", icon: Receipt },
  "/ledger": { label: "Ledger", icon: BookOpen },
  "/customers": { label: "Customers", icon: Users },
  "/suppliers": { label: "Suppliers", icon: Truck },
  "/stock": { label: "Stock Items", icon: Package },
  "/stock-item": { label: "Stock item", icon: Package },
  "/purchase-orders": { label: "Purchase Orders", icon: ShoppingCart },
  "/purchase-order": { label: "Purchase order", icon: ShoppingCart },
  "/reports": { label: "Reports", icon: FileText },
  "/companies": { label: "Companies", icon: Building2 },
  "/sync": { label: "Sync Center", icon: Activity },
  "/settings": { label: "Settings", icon: Settings },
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

  const currentRoute = Object.entries(routeConfig)
    .filter(([key]) => {
      if (key === "/") return pathname === "/";
      return pathname.startsWith(key);
    })
    .sort((a, b) => b[0].length - a[0].length)[0];

  const CurrentIcon = currentRoute?.[1]?.icon ?? Home;
  const currentLabel = currentRoute?.[1]?.label ?? "Home";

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

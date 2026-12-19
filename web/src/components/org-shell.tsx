"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  BookOpen,
  FileText,
  LayoutDashboard,
  Menu,
  Package,
  Receipt,
  ShoppingCart,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { CompanySwitcher, type CompanyOption } from "@/components/company-switcher";

const NAV = [
  { path: "", label: "Overview", icon: LayoutDashboard },
  { path: "/ledgers", label: "Ledgers", icon: BookOpen },
  { path: "/vouchers", label: "Vouchers", icon: Receipt },
  { path: "/stock", label: "Stock", icon: Package },
  { path: "/purchase-orders", label: "Purchase orders", icon: ShoppingCart },
  { path: "/reports", label: "Reports", icon: FileText },
  { path: "/sync", label: "Sync health", icon: Activity },
];

export function OrgShell({
  orgId,
  companies,
  children,
}: {
  orgId: string;
  companies: CompanyOption[];
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const params = useParams<{ companyId?: string }>();
  const base = `/o/${orgId}/c/${params.companyId ?? "all"}`;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {open && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setOpen(false)} />
      )}
      <aside
        className={cn(
          "flex flex-col h-full w-64 bg-sidebar border-r border-sidebar-border select-none",
          "fixed inset-y-0 left-0 z-50 transition-transform md:relative md:translate-x-0 md:z-20 md:shrink-0",
          open ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <button
          onClick={() => setOpen(false)}
          aria-label="Close navigation"
          className="absolute top-3 right-3 md:hidden w-7 h-7 flex items-center justify-center text-muted-foreground"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="px-3 py-3 border-b border-sidebar-border text-sm font-semibold text-foreground">TallySync</div>

        <div className="border-b border-sidebar-border overflow-y-auto max-h-64">
          <CompanySwitcher orgId={orgId} companies={companies} />
        </div>

        <nav className="flex-1 overflow-y-auto py-2 px-2">
          {NAV.map((item) => {
            const href = `${base}${item.path}`;
            const active = item.path === "" ? pathname === base : pathname.startsWith(href);
            return (
              <Link
                key={item.path}
                href={href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-2.5 px-2 py-1.5 rounded-md text-sm mb-0.5",
                  active
                    ? "bg-primary/10 text-primary font-medium"
                    : "text-sidebar-foreground hover:bg-sidebar-accent"
                )}
              >
                <item.icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-2">
          {/* "/" is the agent page, served by the agent itself, not by this app */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a
            href="/"
            className="flex items-center gap-2.5 px-2 py-1.5 rounded-md text-sm text-sidebar-foreground hover:bg-sidebar-accent"
          >
            <ArrowLeft className="h-4 w-4 shrink-0 text-muted-foreground" />
            Agent and setup
          </a>
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <header className="flex md:hidden items-center h-12 px-3 border-b border-border shrink-0">
          <button
            onClick={() => setOpen(true)}
            aria-label="Open navigation"
            className="w-8 h-8 flex items-center justify-center text-muted-foreground"
          >
            <Menu className="h-4 w-4" />
          </button>
          <BarChart3 className="h-4 w-4 ml-2 text-muted-foreground" />
        </header>
        <main className="flex-1 overflow-auto">{children}</main>
      </div>
    </div>
  );
}

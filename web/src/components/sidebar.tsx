"use client";

import { useState, useSyncExternalStore, useCallback, useRef, useEffect, createContext, useContext, useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  LayoutDashboard,
  BookOpen,
  Receipt,
  Users,
  Truck,
  Package,
  BarChart3,
  FileText,
  Settings,
  Lock,
  Building2,
  ChevronRight,
  ChevronsUpDown,
  Check,
  Activity,
  ShoppingCart,
  X,
  Upload,
} from "lucide-react";
import { PAGE_LABEL, isActiveNav } from "@/lib/nav";
import { cn } from "@/lib/utils";
import { useCompanies } from "@/hooks/use-tally-data";
import {
  useSidebarWidth,
  SIDEBAR_MAX_WIDTH as MAX_WIDTH,
  SIDEBAR_DEFAULT_WIDTH as DEFAULT_WIDTH,
  SIDEBAR_COLLAPSED_WIDTH as COLLAPSED_WIDTH,
} from "@/hooks/use-sidebar-width";
import { useCompanyContext } from "@/contexts/company-context";
import { agentCall, useAgentState, type AgentSnapshot } from "@/components/agent-panel";

function agentBadge(s: AgentSnapshot | undefined): { dot: string; text: string } {
  if (!s) return { dot: "bg-muted-foreground/40", text: "Checking agent…" };
  if (s.state === "tally-not-found") return { dot: "bg-amber-500", text: "Setup: connect Tally" };
  if (s.state === "choose-companies") return { dot: "bg-amber-500", text: "Setup: choose companies" };
  if (s.pinSet === false) return { dot: "bg-amber-500", text: "Set a sign-in PIN" };
  if (s.state === "paused") return { dot: "bg-muted-foreground", text: "Paused" };
  if (s.state === "tally-busy") return { dot: "bg-amber-500", text: "Tally busy" };
  return { dot: "bg-emerald-500", text: s.state === "syncing" ? "Syncing" : "Ready" };
}
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { LogOut } from "lucide-react";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

// ── Mobile nav context ─────────────────────────────────────────────────────────
interface MobileNavCtx { open: boolean; toggle: () => void; close: () => void; }

export const MobileNavContext = createContext<MobileNavCtx>({
  open: false, toggle: () => {}, close: () => {},
});

export function useMobileNav() { return useContext(MobileNavContext); }

// ── Window width ──────────────────────────────────────────────────────────────
function useMedia(query: string): boolean {
  const subscribe = useCallback((changed: () => void) => {
    const mq = window.matchMedia(query);
    mq.addEventListener("change", changed);
    return () => mq.removeEventListener("change", changed);
  }, [query]);
  // The server cannot know the window: both sides start from false, or React throws the page away and draws it again.
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

// ── Nav structure ──────────────────────────────────────────────────────────────
const navSections = [
  {
    label: "Overview",
    items: [
      { href: "/", label: PAGE_LABEL["/"], icon: LayoutDashboard },
      { href: "/analytics", label: PAGE_LABEL["/analytics"], icon: BarChart3 },
    ],
  },
  {
    label: "Finance",
    items: [
      { href: "/ledgers", label: PAGE_LABEL["/ledgers"], icon: BookOpen },
      { href: "/vouchers", label: PAGE_LABEL["/vouchers"], icon: Receipt },
      { href: "/reports", label: PAGE_LABEL["/reports"], icon: FileText },
      { href: "/import", label: PAGE_LABEL["/import"], icon: Upload },
    ],
  },
  {
    label: "Parties",
    items: [
      { href: "/customers", label: PAGE_LABEL["/customers"], icon: Users },
      { href: "/suppliers", label: PAGE_LABEL["/suppliers"], icon: Truck },
    ],
  },
  {
    label: "Inventory",
    items: [
      { href: "/stock", label: PAGE_LABEL["/stock"], icon: Package },
      { href: "/purchase-orders", label: PAGE_LABEL["/purchase-orders"], icon: ShoppingCart },
    ],
  },
  {
    label: "Platform",
    items: [
      { href: "/sync", label: PAGE_LABEL["/sync"], icon: Activity },
      { href: "/companies", label: PAGE_LABEL["/companies"], icon: Building2 },
      { href: "/settings", label: PAGE_LABEL["/settings"], icon: Settings },
    ],
  },
];

interface SidebarProps {
  children: React.ReactNode;
}

export function AppShell({ children }: SidebarProps) {
  const { width, setWidth, collapsed } = useSidebarWidth();
  const [isResizing, setIsResizing] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const sidebarRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const { data: companies = [] } = useCompanies();
  const { companyName, setCompanyName } = useCompanyContext();
  const isMobile = useMedia("(max-width: 767px)");
  // A small laptop window: the menu becomes an icon rail so tables keep their room. The saved width is left alone.
  const isNarrow = useMedia("(min-width: 768px) and (max-width: 1099px)");
  const { data: agent } = useAgentState();
  const badge = agentBadge(agent);

  // Derive effective values
  const effectiveWidth = isMobile ? DEFAULT_WIDTH : isNarrow ? COLLAPSED_WIDTH : width;
  const effectiveCollapsed = isMobile ? false : isNarrow || collapsed;

  // Default to the first company until the user picks one
  const selectedCompany = companies.find((c) => c.name === companyName) ?? companies[0] ?? null;
  const selectedName = selectedCompany?.name;
  useEffect(() => {
    if (selectedName) setCompanyName(selectedName);
  }, [selectedName, setCompanyName]);

  // Close mobile nav on route change (adjust state during render, not in an effect)
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setMobileOpen(false);
  }

  // Lock body scroll when mobile nav is open
  useEffect(() => {
    if (mobileOpen) document.body.style.overflow = "hidden";
    else document.body.style.overflow = "";
    return () => { document.body.style.overflow = ""; };
  }, [mobileOpen]);

  const startResizing = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setIsResizing(true);
  }, []);

  useEffect(() => {
    if (!isResizing) return;
    const handleMouseMove = (e: MouseEvent) => {
      const newWidth = e.clientX;
      if (newWidth < COLLAPSED_WIDTH + 20) setWidth(COLLAPSED_WIDTH);
      else if (newWidth > MAX_WIDTH) setWidth(MAX_WIDTH);
      else setWidth(newWidth);
    };
    const handleMouseUp = () => setIsResizing(false);
    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
    return () => {
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };
  }, [isResizing, setWidth]);

  const toggleCollapse = () => {
    setWidth(collapsed ? DEFAULT_WIDTH : COLLAPSED_WIDTH);
  };

  const mobileNavCtx = useMemo(() => ({
    open: mobileOpen,
    toggle: () => setMobileOpen((p) => !p),
    close: () => setMobileOpen(false),
  }), [mobileOpen]);

  return (
    <MobileNavContext.Provider value={mobileNavCtx}>
      <div className="print-flow flex h-screen overflow-hidden bg-background print:block print:h-auto print:overflow-visible">

        {/* Mobile backdrop */}
        <AnimatePresence>
          {mobileOpen && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              className="fixed inset-0 z-40 bg-black/50 md:hidden"
              onClick={() => setMobileOpen(false)}
            />
          )}
        </AnimatePresence>

        {/* Sidebar */}
        <aside
          ref={sidebarRef as React.RefObject<HTMLElement>}
          style={{ width: effectiveWidth }}
          className={cn(
            "group flex flex-col h-full bg-sidebar border-r border-sidebar-border select-none print:hidden",
            // Mobile: fixed overlay, slide from left
            "fixed inset-y-0 left-0 z-50",
            "transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
            mobileOpen ? "translate-x-0" : "-translate-x-full max-md:invisible",
            // Desktop: inline in flex layout (md:relative restores positioning context for resize handle)
            "md:relative md:translate-x-0 md:z-20 md:shrink-0",
            isResizing && "!transition-none",
          )}
        >
          {/* Mobile close button */}
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="absolute top-3 right-3 md:hidden flex items-center justify-center w-7 h-7 rounded-md text-muted-foreground hover:text-foreground hover:bg-sidebar-accent transition-colors"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Company switcher */}
          <div className="flex items-center gap-2 px-3 py-3 border-b border-sidebar-border">
            <DropdownMenu>
              <DropdownMenuTrigger aria-label={`Company: ${selectedCompany?.name ?? "none"}. Switch company`} className={cn(
                "flex items-center gap-2 rounded-lg p-1.5 hover:bg-sidebar-accent transition-colors duration-100 cursor-pointer w-full min-w-0",
                effectiveCollapsed && "justify-center"
              )}>
                <div
                  className="flex items-center justify-center w-7 h-7 rounded-md text-white text-xs font-semibold shrink-0"
                  style={{ background: selectedCompany?.color ?? "#5B5BD6" }}
                >
                  {selectedCompany?.initials ?? "CO"}
                </div>
                <AnimatePresence>
                  {!effectiveCollapsed && (
                    <motion.div
                      initial={{ opacity: 0, width: 0 }}
                      animate={{ opacity: 1, width: "auto" }}
                      exit={{ opacity: 0, width: 0 }}
                      className="flex-1 min-w-0 flex items-center justify-between"
                    >
                      <span className="text-sm font-medium text-sidebar-foreground truncate">
                        {selectedCompany?.name ?? "Select company"}
                      </span>
                      <ChevronsUpDown className="h-3.5 w-3.5 text-muted-foreground shrink-0 ml-1" />
                    </motion.div>
                  )}
                </AnimatePresence>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="w-56 ml-2" align="start">
                <DropdownMenuGroup>
                  <DropdownMenuLabel className="text-xs text-muted-foreground">Switch company</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  {companies.map((co) => (
                    <DropdownMenuItem
                      key={co.id}
                      onClick={() => setCompanyName(co.name)}
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      <div
                        className="flex items-center justify-center w-5 h-5 rounded text-white text-[10px] font-semibold shrink-0"
                        style={{ background: co.color }}
                      >
                        {co.initials}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="text-sm truncate">{co.name}</div>
                      </div>
                      {selectedCompany?.id === co.id && (
                        <Check className="h-3.5 w-3.5 text-primary shrink-0" />
                      )}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem className="cursor-pointer" onClick={() => setMobileOpen(false)}>
                    <Link href="/companies" className="text-sm w-full">
                      All companies →
                    </Link>
                  </DropdownMenuItem>
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          {!effectiveCollapsed && <ReadOnlyBadge className="flex w-full px-4 py-2 border-b border-sidebar-border" />}

          {/* Nav */}
          <nav aria-label="Main" className="flex-1 overflow-y-auto py-2 px-2">
            {navSections.map((section) => (
              <div key={section.label} className="mb-3">
                <AnimatePresence>
                  {!effectiveCollapsed && (
                    <motion.div
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground"
                    >
                      {section.label}
                    </motion.div>
                  )}
                </AnimatePresence>
                {section.items.filter((item) => !(agent?.remote === true && item.href === "/import")).map((item) => {
                  const isActive =
                    isActiveNav(item.href, pathname);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => isMobile && setMobileOpen(false)}
                      className={cn(
                        "flex items-center gap-2.5 px-2 py-1.5 rounded-md text-sm transition-all duration-100 mb-0.5 group",
                        effectiveCollapsed && "justify-center",
                        isActive
                          ? "bg-primary/10 text-primary font-medium"
                          : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                      )}
                      title={effectiveCollapsed ? item.label : undefined}
                      aria-label={effectiveCollapsed ? item.label : undefined}
                      aria-current={isActive ? "page" : undefined}
                    >
                      <item.icon
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          isActive ? "text-primary" : "text-muted-foreground group-hover:text-foreground"
                        )}
                      />
                      <AnimatePresence>
                        {!effectiveCollapsed && (
                          <motion.div
                            initial={{ opacity: 0, width: 0 }}
                            animate={{ opacity: 1, width: "auto" }}
                            exit={{ opacity: 0, width: 0 }}
                            className="flex items-center gap-1.5 flex-1 min-w-0 overflow-hidden"
                          >
                            <span className="truncate">{item.label}</span>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </Link>
                  );
                })}
              </div>
            ))}
          </nav>

          {/* Footer */}
          <div className="border-t border-sidebar-border p-2">
            {agent?.remote === true && !effectiveCollapsed && <p className="px-2 pb-1 text-[11px] text-muted-foreground">Signed in from another device</p>}
            {/* "/" is the agent page, served by the agent, not by this app */}
            {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
            <a
              href="/w/sync"
              title="Agent and setup"
              aria-label={`Agent and setup: ${badge.text}`}
              className={cn(
                "flex items-center gap-2.5 px-2 py-1.5 rounded-md text-sm text-sidebar-foreground hover:bg-sidebar-accent",
                effectiveCollapsed && "justify-center"
              )}
            >
              <span className="relative shrink-0">
                <Settings className="h-4 w-4 text-muted-foreground" />
                <span className={cn("absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full ring-2 ring-sidebar", badge.dot)} />
              </span>
              {!effectiveCollapsed && (
                <span className="min-w-0 leading-tight">
                  <span className="block truncate">Agent and setup</span>
                  <span className="block truncate text-[11px] text-muted-foreground">{badge.text}</span>
                </span>
              )}
            </a>
            {agent?.pinSet === true && (
              <button
                type="button"
                aria-label="Lock"
                title="Lock: sign out and ask for the PIN again"
                onClick={() => void agentCall("sign-out").then(() => window.location.assign("/"))}
                className={cn(
                  "mt-0.5 flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-sm text-sidebar-foreground hover:bg-sidebar-accent",
                  effectiveCollapsed && "justify-center"
                )}
              >
                <Lock className="h-4 w-4 shrink-0 text-muted-foreground" />
                {!effectiveCollapsed && <span className="truncate">Lock</span>}
              </button>
            )}
          </div>

          {/* Resize handle — desktop only */}
          <div
            onMouseDown={startResizing}
            onDoubleClick={toggleCollapse}
            className={cn(
              isNarrow ? "hidden" : "hidden md:block",
              "absolute right-0 top-0 bottom-0 w-1 cursor-col-resize group z-10",
              "hover:bg-primary/40 transition-colors duration-200",
              isResizing && "bg-primary/60"
            )}
          />

          {/* Collapse toggle arrow — desktop only */}
          <button
            type="button"
            aria-label={collapsed ? "Expand the menu" : "Collapse the menu"}
            onClick={toggleCollapse}
            className={cn(
              isNarrow ? "hidden" : "hidden md:flex",
              " absolute -right-3 top-[72px] items-center justify-center w-6 h-6",
              "bg-background border border-border rounded-full shadow-sm",
              "text-muted-foreground hover:text-foreground hover:bg-accent transition-all duration-150",
              "opacity-0 group-hover:opacity-100 focus:opacity-100",
              "z-20"
            )}
            style={{ opacity: isResizing ? 1 : undefined }}
          >
            <motion.div animate={{ rotate: collapsed ? 0 : 180 }} transition={{ duration: 0.2 }}>
              <ChevronRight className="h-3 w-3" />
            </motion.div>
          </button>
        </aside>

        {/* Cursor overlay during resize */}
        {isResizing && (
          <div className="fixed inset-0 z-50 cursor-col-resize" />
        )}

        {/* Main content — on mobile takes full width since sidebar is fixed */}
        <div className="print-flow flex-1 flex flex-col min-w-0 overflow-hidden">
          {children}
        </div>
      </div>
    </MobileNavContext.Provider>
  );
}

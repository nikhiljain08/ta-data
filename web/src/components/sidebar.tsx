"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import {
  Activity, Asterisk, BarChart3, BookOpen, Building2, ChevronsLeft, ChevronsRight, FileText, LayoutDashboard, Lock, Package, Receipt, Settings, ShoppingCart, Truck, Upload, Users, X,
} from "lucide-react";
import { agentCall, useAgentState } from "@/components/agent-panel";
import { ThemeToggle } from "@/components/shell/theme-toggle";
import { useRailOpen } from "@/hooks/use-rail-open";
import { agentBadge } from "@/lib/agent-badge";
import { PAGE_LABEL, isActiveNav, type PagePath } from "@/lib/nav";
import { cn } from "@/lib/utils";

interface MobileNavCtx { open: boolean; toggle: () => void; close: () => void }
const MobileNavContext = createContext<MobileNavCtx>({ open: false, toggle: () => {}, close: () => {} });
export function useMobileNav() { return useContext(MobileNavContext); }

function useMedia(query: string): boolean {
  const subscribe = useCallback((changed: () => void) => {
    const mq = window.matchMedia(query);
    mq.addEventListener("change", changed);
    return () => mq.removeEventListener("change", changed);
  }, [query]);
  // The server cannot know the window: both sides start from false, or React throws the page away and draws it again.
  return useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
}

/** Groups are shown by the space between them. */
const NAV: { href: PagePath; icon: typeof Users }[][] = [
  [{ href: "/", icon: LayoutDashboard }, { href: "/analytics", icon: BarChart3 }],
  [{ href: "/ledgers", icon: BookOpen }, { href: "/vouchers", icon: Receipt }, { href: "/reports", icon: FileText }, { href: "/import", icon: Upload }],
  [{ href: "/customers", icon: Users }, { href: "/suppliers", icon: Truck }],
  [{ href: "/stock", icon: Package }, { href: "/purchase-orders", icon: ShoppingCart }],
  [{ href: "/sync", icon: Activity }, { href: "/companies", icon: Building2 }],
];

const ROUND = "flex h-10 items-center rounded-full text-sm font-semibold transition-colors";
const LABEL = "truncate pr-4";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { open: railOpen, setOpen: setRailOpen } = useRailOpen();
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const isMobile = useMedia("(max-width: 767px)");
  // A small laptop window: tables keep their room. The saved choice is left alone.
  const isNarrow = useMedia("(min-width: 768px) and (max-width: 1099px)");
  const reduced = useReducedMotion() === true;
  const { data: agent } = useAgentState();
  const badge = agentBadge(agent);
  const wide = isMobile || (railOpen && !isNarrow);

  // Close on a page change (state is adjusted while drawing, not in an effect).
  const [prevPathname, setPrevPathname] = useState(pathname);
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setMobileOpen(false);
  }

  useEffect(() => {
    if (!mobileOpen) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setMobileOpen(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [mobileOpen]);

  const ctx = useMemo(() => ({ open: mobileOpen, toggle: () => setMobileOpen((p) => !p), close: () => setMobileOpen(false) }), [mobileOpen]);
  const icon = "flex size-10 shrink-0 items-center justify-center [&_svg]:size-[18px]";
  const spring = reduced ? { duration: 0 } : { type: "spring" as const, stiffness: 420, damping: 36 };

  return (
    <MobileNavContext.Provider value={ctx}>
      <div className="print-flow flex h-screen overflow-hidden bg-background print:block print:h-auto print:overflow-visible">
        <AnimatePresence>
          {mobileOpen && (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }} className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setMobileOpen(false)} />
          )}
        </AnimatePresence>

        <aside
          className={cn(
            "fixed inset-y-0 left-0 z-50 flex h-full select-none flex-col bg-sidebar py-4 print:hidden",
            "transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]",
            mobileOpen ? "translate-x-0" : "-translate-x-full max-md:invisible",
            "md:relative md:z-20 md:shrink-0 md:translate-x-0",
            wide ? "w-60 px-4" : "w-[76px] px-[18px]",
          )}
        >
          <div className="flex shrink-0 items-center">
            <Link href="/" aria-label="TallySync, Dashboard" className={cn("flex items-center rounded-2xl text-foreground", wide ? "gap-2.5 text-base font-extrabold tracking-tight" : "w-10 flex-col text-xs font-extrabold leading-none")}>
              <Asterisk aria-hidden className="size-8" strokeWidth={2.6} />
              {wide ? "TallySync" : "Tally"}
            </Link>
            <button type="button" aria-label="Close navigation" onClick={() => setMobileOpen(false)} className="ml-auto flex size-10 items-center justify-center rounded-full bg-sidebar-accent md:hidden">
              <X className="size-4" />
            </button>
          </div>

          <nav aria-label="Main" className="-mx-4 flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden px-4 pb-6 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {/* my-auto, not justify-center: a centred menu taller than the window spills past the top, under the logo, where it cannot be scrolled to.
                The padding is room for the picked entry's glow, which the scroll box would otherwise cut. */}
            <div className="my-auto space-y-3.5">
              {NAV.map((group) => (
                <ul key={group[0]!.href} className="space-y-1.5">
                  {group.filter((n) => !(agent?.remote === true && n.href === "/import")).map((n) => {
                    const on = isActiveNav(n.href, pathname);
                    const label = PAGE_LABEL[n.href];
                    return (
                      <li key={n.href}>
                        <Link href={n.href} title={wide ? undefined : label} aria-label={wide ? undefined : label} aria-current={on ? "page" : undefined} className={cn(ROUND, "relative", on ? "text-white" : "bg-sidebar-accent text-sidebar-foreground hover:bg-iris-light hover:text-iris-foreground")}>
                          {on && <motion.span layoutId="rail-picked" aria-hidden className="absolute inset-0 rounded-full bg-iris shadow-[0_8px_18px_rgb(75_67_219/0.32)]" transition={spring} />}
                          <span className={cn("relative", icon)}><n.icon aria-hidden /></span>
                          {wide && <span className={cn("relative", LABEL)}>{label}</span>}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              ))}
            </div>
          </nav>

          <div className="shrink-0 space-y-1.5">
            {agent?.remote === true && wide && <p className="px-3 pb-1 text-xs text-muted-foreground">Signed in from another device</p>}
            <Link href="/settings" title={`Settings. ${badge.text}`} aria-label={`Settings. ${badge.text}`} aria-current={isActiveNav("/settings", pathname) ? "page" : undefined} className={cn(ROUND, "border border-sidebar-border", isActiveNav("/settings", pathname) ? "border-iris bg-iris text-white" : "hover:bg-sidebar-accent")}>
              <span className={cn("relative -ml-px", icon)}>
                <Settings aria-hidden />
                <span aria-hidden className={cn("absolute right-0 top-0 size-2.5 rounded-full ring-2 ring-sidebar", badge.dot)} />
              </span>
              {wide && <span className="min-w-0 pr-4 leading-tight"><span className="block truncate">Settings</span><span className={cn("block truncate text-xs font-medium", !isActiveNav("/settings", pathname) && "text-muted-foreground")}>{badge.text}</span></span>}
            </Link>
            <ThemeToggle label className={cn(ROUND, "w-full gap-2.5 bg-sidebar-accent px-[11px] sm:hidden [&_svg]:size-[18px]")} />
            {agent?.pinSet === true && (
              <button type="button" aria-label="Lock" title="Lock: sign out and ask for the PIN again" onClick={() => void agentCall("sign-out").then(() => window.location.assign("/"))} className={cn(ROUND, "w-full cursor-pointer bg-ink text-ink-foreground hover:bg-ink/85")}>
                <span className={icon}><Lock aria-hidden /></span>
                {wide && <span className={LABEL}>Lock</span>}
              </button>
            )}
            {!isMobile && !isNarrow && (
              <button type="button" aria-label={railOpen ? "Hide the names" : "Show the names"} title={railOpen ? "Hide the names" : "Show the names"} onClick={() => setRailOpen(!railOpen)} className={cn(ROUND, "w-full cursor-pointer text-muted-foreground hover:bg-sidebar-accent hover:text-foreground")}>
                <span className={icon}>{railOpen ? <ChevronsLeft aria-hidden /> : <ChevronsRight aria-hidden />}</span>
                {wide && <span className={LABEL}>Hide the names</span>}
              </button>
            )}
          </div>
        </aside>

        <div className="print-flow flex min-w-0 flex-1 flex-col overflow-hidden">{children}</div>
      </div>
    </MobileNavContext.Provider>
  );
}

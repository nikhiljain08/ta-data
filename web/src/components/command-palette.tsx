"use client";

import { useEffect, useState, useCallback } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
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
  ArrowRight,
  RefreshCw,
  Download,
  Command,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface CommandItem {
  id: string;
  label: string;
  sublabel?: string;
  icon: React.ElementType;
  category: string;
  href?: string;
  action?: () => void;
  kbd?: string[];
  color?: string;
}

const navItems: CommandItem[] = [
  { id: "dashboard", label: "Dashboard", sublabel: "Overview & KPIs", icon: LayoutDashboard, category: "Navigation", href: "/" },
  { id: "analytics", label: "Analytics", sublabel: "P&L, ratios, trends", icon: BarChart3, category: "Navigation", href: "/analytics" },
  { id: "ledgers", label: "Ledgers", sublabel: "Account balances", icon: BookOpen, category: "Navigation", href: "/ledgers" },
  { id: "vouchers", label: "Vouchers", sublabel: "All transactions", icon: Receipt, category: "Navigation", href: "/vouchers" },
  { id: "customers", label: "Customers", sublabel: "Receivables & party ledgers", icon: Users, category: "Navigation", href: "/customers" },
  { id: "suppliers", label: "Suppliers", sublabel: "Payables & creditors", icon: Truck, category: "Navigation", href: "/suppliers" },
  { id: "stock", label: "Stock & Inventory", sublabel: "Item positions & movement", icon: Package, category: "Navigation", href: "/stock" },
  { id: "reports", label: "Reports", sublabel: "Trial balance, day book, registers, outstanding", icon: FileText, category: "Navigation", href: "/reports" },
  { id: "companies", label: "Companies", sublabel: "Connected Tally companies", icon: Building2, category: "Navigation", href: "/companies" },
  { id: "settings", label: "Settings", sublabel: "PIN, backup, updates, about", icon: Settings, category: "Navigation", href: "/settings" },
];

const actionItems: CommandItem[] = [
  { id: "sync", label: "Sync Tally data", sublabel: "View sync status & history", icon: RefreshCw, category: "Actions", href: "/sync", kbd: ["⌘", "R"] },
  { id: "export", label: "Export to Excel", sublabel: "Current view as .xlsx", icon: Download, category: "Actions" },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const router = useRouter();

  const allItems = [...navItems, ...actionItems];

  const filtered = query.trim()
    ? allItems.filter(
        (item) =>
          item.label.toLowerCase().includes(query.toLowerCase()) ||
          item.sublabel?.toLowerCase().includes(query.toLowerCase()) ||
          item.category.toLowerCase().includes(query.toLowerCase())
      )
    : allItems;

  const grouped = filtered.reduce(
    (acc, item) => {
      if (!acc[item.category]) acc[item.category] = [];
      acc[item.category].push(item);
      return acc;
    },
    {} as Record<string, CommandItem[]>
  );

  const flatFiltered = Object.values(grouped).flat();

  const handleSelect = useCallback(
    (item: CommandItem) => {
      if (item.href) {
        router.push(item.href);
      }
      item.action?.();
      setOpen(false);
      setQuery("");
    },
    [router]
  );

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || e.key === "/") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setQuery("");
      }
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((i) => Math.min(i + 1, flatFiltered.length - 1));
      }
      if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((i) => Math.max(i - 1, 0));
      }
      if (e.key === "Enter") {
        e.preventDefault();
        const item = flatFiltered[selectedIndex];
        if (item) handleSelect(item);
      }
    };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [open, flatFiltered, selectedIndex, handleSelect]);

  let itemIndex = 0;

  return (
    <>
      {/* Trigger button in topbar */}
      <button
        onClick={() => setOpen(true)}
        className="flex items-center gap-2 px-3 py-1.5 text-sm text-muted-foreground bg-secondary hover:bg-accent border border-border rounded-md transition-colors duration-100 cursor-pointer"
      >
        <Search className="h-3.5 w-3.5" />
        <span className="hidden sm:inline">Search...</span>
        <span className="hidden md:flex items-center gap-0.5">
          <kbd className="inline-flex items-center justify-center h-4 w-4 text-[10px] font-mono bg-background border border-border rounded">
            ⌘
          </kbd>
          <kbd className="inline-flex items-center justify-center h-4 w-4 text-[10px] font-mono bg-background border border-border rounded">
            K
          </kbd>
        </span>
      </button>

      <AnimatePresence>
        {open && (
          <>
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px]"
              onClick={() => { setOpen(false); setQuery(""); }}
            />

            {/* Palette */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: -8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -8 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              className="fixed left-1/2 top-[15vh] z-50 w-full max-w-[580px] -translate-x-1/2"
            >
              <div className="bg-popover border border-border rounded-xl shadow-2xl overflow-hidden">
                {/* Search input */}
                <div className="flex items-center gap-3 px-4 py-3 border-b border-border">
                  <Search className="h-4 w-4 text-muted-foreground shrink-0" />
                  <input
                    autoFocus
                    value={query}
                    onChange={(e) => { setQuery(e.target.value); setSelectedIndex(0); }}
                    placeholder="Search pages, ledgers, actions..."
                    className="flex-1 bg-transparent text-sm text-foreground placeholder:text-muted-foreground outline-none"
                  />
                  <kbd
                    onClick={() => { setOpen(false); setQuery(""); }}
                    className="inline-flex items-center justify-center h-5 px-1.5 text-[10px] font-mono text-muted-foreground bg-muted border border-border rounded cursor-pointer"
                  >
                    esc
                  </kbd>
                </div>

                {/* Results */}
                <div className="max-h-[400px] overflow-y-auto overscroll-contain">
                  {flatFiltered.length === 0 ? (
                    <div className="py-12 text-center text-sm text-muted-foreground">
                      No results for &ldquo;{query}&rdquo;
                    </div>
                  ) : (
                    Object.entries(grouped).map(([category, items]) => (
                      <div key={category}>
                        <div className="px-4 py-2 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                          {category}
                        </div>
                        {items.map((item) => {
                          const currentIndex = itemIndex++;
                          const isSelected = currentIndex === selectedIndex;
                          return (
                            <button
                              key={item.id}
                              onClick={() => handleSelect(item)}
                              onMouseEnter={() => setSelectedIndex(currentIndex)}
                              className={cn(
                                "w-full flex items-center gap-3 px-4 py-2.5 text-left transition-colors duration-75 cursor-pointer",
                                isSelected ? "bg-accent" : "hover:bg-accent"
                              )}
                            >
                              <div
                                className={cn(
                                  "flex items-center justify-center w-7 h-7 rounded-lg shrink-0",
                                  item.color
                                    ? "text-white"
                                    : "bg-muted text-muted-foreground"
                                )}
                                style={
                                  item.color ? { background: item.color } : undefined
                                }
                              >
                                <item.icon className="h-3.5 w-3.5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="text-sm font-medium text-foreground truncate">
                                  {item.label}
                                </div>
                                {item.sublabel && (
                                  <div className="text-xs text-muted-foreground truncate">
                                    {item.sublabel}
                                  </div>
                                )}
                              </div>
                              {item.kbd ? (
                                <div className="flex gap-0.5 shrink-0">
                                  {item.kbd.map((k, i) => (
                                    <kbd
                                      key={i}
                                      className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 text-[9px] font-mono text-muted-foreground bg-muted border border-border rounded"
                                    >
                                      {k}
                                    </kbd>
                                  ))}
                                </div>
                              ) : (
                                isSelected && (
                                  <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
                                )
                              )}
                            </button>
                          );
                        })}
                      </div>
                    ))
                  )}
                </div>

                {/* Footer */}
                <div className="flex items-center gap-4 px-4 py-2.5 border-t border-border bg-muted/50">
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <kbd className="inline-flex items-center justify-center h-4 w-4 text-[9px] font-mono bg-background border border-border rounded">↑↓</kbd>
                    navigate
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <kbd className="inline-flex items-center justify-center h-4 w-4 text-[9px] font-mono bg-background border border-border rounded">↵</kbd>
                    open
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground">
                    <kbd className="inline-flex items-center justify-center h-4 px-1 text-[9px] font-mono bg-background border border-border rounded">esc</kbd>
                    close
                  </div>
                  <div className="ml-auto flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Command className="h-2.5 w-2.5" />
                    Tally Analytics
                  </div>
                </div>
              </div>
            </motion.div>
          </>
        )}
      </AnimatePresence>
    </>
  );
}

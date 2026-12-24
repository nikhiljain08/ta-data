"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Activity,
  BarChart3,
  BookOpen,
  Building2,
  FileText,
  LayoutDashboard,
  Package,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  Truck,
  Upload,
  Users,
} from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

export interface CommandItem {
  id: string;
  label: string;
  sublabel: string;
  icon: React.ElementType;
  category: string;
  href: string;
}

const navItems: CommandItem[] = [
  { id: "dashboard", label: "Dashboard", sublabel: "Overview & KPIs", icon: LayoutDashboard, category: "Pages", href: "/" },
  { id: "analytics", label: "Analytics", sublabel: "Trends and ratios", icon: BarChart3, category: "Pages", href: "/analytics" },
  { id: "ledgers", label: "Ledgers", sublabel: "Account balances", icon: BookOpen, category: "Pages", href: "/ledgers" },
  { id: "vouchers", label: "Vouchers", sublabel: "All transactions", icon: Receipt, category: "Pages", href: "/vouchers" },
  { id: "customers", label: "Customers", sublabel: "Receivables & party ledgers", icon: Users, category: "Pages", href: "/customers" },
  { id: "suppliers", label: "Suppliers", sublabel: "Payables & creditors", icon: Truck, category: "Pages", href: "/suppliers" },
  { id: "stock", label: "Stock items", sublabel: "Quantity, rate and value", icon: Package, category: "Pages", href: "/stock" },
  { id: "purchase-orders", label: "Purchase orders", sublabel: "Orders placed with suppliers", icon: ShoppingCart, category: "Pages", href: "/purchase-orders" },
  { id: "reports", label: "Reports", sublabel: "Trial balance, day book, registers, outstanding", icon: FileText, category: "Pages", href: "/reports" },
  { id: "import", label: "Import", sublabel: "Add ledgers and vouchers from Excel", icon: Upload, category: "Pages", href: "/import" },
  { id: "sync", label: "Sync Center", sublabel: "Sync status and history", icon: Activity, category: "Pages", href: "/sync" },
  { id: "companies", label: "Companies", sublabel: "Connected Tally companies", icon: Building2, category: "Pages", href: "/companies" },
  { id: "settings", label: "Settings", sublabel: "PIN, backup, updates, about", icon: Settings, category: "Pages", href: "/settings" },
];


/** Pages that match, then a search of the records themselves for the same words. */
export function paletteItems(query: string): CommandItem[] {
  const q = query.trim();
  if (q === "") return navItems;
  const low = q.toLowerCase();
  const pages = navItems.filter((i) => i.label.toLowerCase().includes(low) || i.sublabel.toLowerCase().includes(low));
  const find = (id: string, noun: string, path: string, icon: React.ElementType): CommandItem => ({
    id: `find-${id}`, label: `Search ${noun} for "${q}"`, sublabel: `Opens ${noun} with this search`, icon, category: "Search records", href: `${path}?q=${encodeURIComponent(q.slice(0, 100))}`,
  });
  return [...pages, find("vouchers", "vouchers", "/vouchers", Receipt), find("ledgers", "ledgers", "/ledgers", BookOpen), find("stock", "stock items", "/stock", Package)];
}

/** "/" is a normal character while typing: voucher numbers hold it. */
export function isTyping(el: { tagName?: string; isContentEditable?: boolean } | null): boolean {
  return el !== null && (el.isContentEditable === true || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName ?? ""));
}

export function PaletteBody({ query, index, onQuery, onIndex, onPick }: { query: string; index: number; onQuery: (q: string) => void; onIndex: (i: number) => void; onPick: (i: CommandItem) => void }) {
  const items = paletteItems(query);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
  }, [index, query]);
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") onIndex(Math.min(index + 1, items.length - 1));
    else if (e.key === "ArrowUp") onIndex(Math.max(index - 1, 0));
    else if (e.key === "Enter" && items[index]) onPick(items[index]);
    else return;
    e.preventDefault();
  };
  const categories = [...new Set(items.map((i) => i.category))];
  return (
    <>
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        <Search aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
        <input
          role="combobox"
          aria-label="Search pages and records"
          aria-expanded
          aria-controls="palette-list"
          aria-activedescendant={items[index] ? `palette-${items[index].id}` : undefined}
          autoComplete="off"
          value={query}
          onChange={(e) => onQuery(e.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Search pages, vouchers, ledgers…"
          className="flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
        />
      </div>
      <div ref={list} id="palette-list" role="listbox" aria-label="Results" className="max-h-[400px] overflow-y-auto overscroll-contain pb-2">
        {categories.map((cat) => (
          <div key={cat} role="group" aria-label={cat}>
            <div aria-hidden className="px-4 py-2 text-xs font-semibold text-muted-foreground">{cat}</div>
            {items.map((item, i) =>
              item.category !== cat ? null : (
                <div
                  key={item.id}
                  id={`palette-${item.id}`}
                  role="option"
                  aria-selected={i === index}
                  onClick={() => onPick(item)}
                  onMouseMove={() => i !== index && onIndex(i)}
                  className={cn("flex cursor-pointer items-center gap-3 px-4 py-2.5", i === index && "bg-accent")}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                    <item.icon aria-hidden className="h-3.5 w-3.5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium text-foreground">{item.label}</span>
                    <span className="block truncate text-xs text-muted-foreground">{item.sublabel}</span>
                  </span>
                </div>
              ),
            )}
          </div>
        ))}
      </div>
      <p className="border-t border-border bg-muted/50 px-4 py-2.5 text-xs text-muted-foreground">↑↓ to move · Enter to open · Esc to close</p>
    </>
  );
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const router = useRouter();

  const change = (next: boolean) => {
    setOpen(next);
    setQuery("");
    setIndex(0);
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const combo = e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey);
      const slash = e.key === "/" && !e.metaKey && !e.ctrlKey && !e.altKey && !isTyping(document.activeElement as HTMLElement | null);
      if (!combo && !slash) return;
      e.preventDefault();
      setQuery("");
      setIndex(0);
      setOpen((prev) => (combo ? !prev : true));
    };
    document.addEventListener("keydown", down);
    return () => document.removeEventListener("keydown", down);
  }, []);

  return (
    <>
      <button
        type="button"
        onClick={() => change(true)}
        aria-label="Search (Ctrl K)"
        aria-haspopup="dialog"
        className="flex h-11 shrink-0 cursor-pointer items-center gap-2.5 rounded-full bg-card px-3.5 text-sm text-muted-foreground transition-colors hover:bg-accent sm:pl-4 sm:pr-2"
      >
        <Search aria-hidden className="size-[18px]" />
        <span className="hidden sm:inline xl:min-w-40 xl:text-left">Search<span className="hidden xl:inline"> vouchers, ledgers</span></span>
        <kbd className="hidden rounded-full bg-surface px-2.5 py-1 font-sans text-xs font-semibold md:inline">Ctrl K</kbd>
      </button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent showCloseButton={false} className="top-[15vh] block translate-y-0 overflow-hidden rounded-3xl p-0 sm:max-w-[580px]">
          <DialogTitle className="sr-only">Search</DialogTitle>
          <PaletteBody
            query={query}
            index={index}
            onQuery={(q) => { setQuery(q); setIndex(0); }}
            onIndex={setIndex}
            onPick={(i) => { change(false); router.push(i.href); }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}

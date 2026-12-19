import { Activity, BookOpen, FileText, LayoutDashboard, Menu, Moon, Package, Receipt, Server, ShoppingCart, Sun, X, type LucideIcon } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ListKind, SyncHealth } from "../../main/query/types";
import type { QueryBridge } from "./bridge";
import { DetailPage } from "./DetailPage";
import { formatAgo } from "./format";
import { freshListState, ListPage, type ListState } from "./ListPage";
import { Overview } from "./Overview";
import { Reports } from "./Reports";
import { hrefFor, LIST_PAGES, parseHash, type Page, type Route } from "./route";
import { SyncPage } from "./SyncPage";
import { cn } from "../ui/cn";
import { useTheme } from "../useTheme";
import { useQuery } from "./useQuery";

const NAV: { page: Page; label: string; icon: LucideIcon }[] = [
  { page: "overview", label: "Overview", icon: LayoutDashboard },
  { page: "ledgers", label: "Ledgers", icon: BookOpen },
  { page: "vouchers", label: "Vouchers", icon: Receipt },
  { page: "stock-items", label: "Stock items", icon: Package },
  { page: "purchase-orders", label: "Purchase orders", icon: ShoppingCart },
  { page: "reports", label: "Reports", icon: FileText },
  { page: "sync", label: "Sync health", icon: Activity },
  { page: "agent", label: "Agent", icon: Server },
];

interface Props {
  api: QueryBridge;
  /** Agent controls (pause, sync now, updates). Leave out on the website: it only reads. */
  agent?: ReactNode;
  now?: () => Date;
  /** How often to poll sync health while the window is visible. 0 = never. */
  pollMs?: number;
}

function banner(h: SyncHealth | null, scope: Route["scope"], now: Date): { cls: string; text: string } {
  if (h === null) return { cls: "", text: "Checking" };
  const cos = h.companies.filter((c) => scope === "all" || c.companyId === scope);
  const status = scope === "all" ? h.status : (cos[0]?.status ?? "never");
  const latest = cos.map((c) => c.lastSyncAt).filter((x): x is string => x !== null).sort().pop() ?? null;
  const ago = latest === null ? "" : ` Last sync ${formatAgo(latest, now)}.`;
  switch (status) {
    case "ok":
      return { cls: "ok", text: `Up to date.${ago}` };
    case "stale":
      return { cls: "warn", text: `Data may be out of date.${ago}` };
    case "failing": {
      const e = cos.find((c) => c.lastError !== null)?.lastError;
      return { cls: "bad", text: `Last sync failed.${e ? ` ${e.message}.` : ""}${ago}` };
    }
    default:
      return { cls: "", text: "Not synced yet." };
  }
}

export function Dashboard({ api, agent, now = () => new Date(), pollMs = 5000 }: Props) {
  const [route, setRoute] = useState<Route>(() => parseHash(window.location.hash));
  const [health, setHealth] = useState<SyncHealth | null>(null);
  const [listStates, setListStates] = useState<Partial<Record<ListKind, ListState>>>({});
  const [theme, toggleTheme] = useTheme();
  const [navOpen, setNavOpen] = useState(false);

  useEffect(() => {
    const on = () => setRoute(parseHash(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

  const refresh = useCallback(() => {
    api.querySyncHealth().then((r) => {
      if (r.ok) setHealth(r.data);
    }, () => {});
  }, [api]);
  useEffect(() => {
    refresh();
    if (pollMs <= 0) return;
    const t = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, pollMs);
    const vis = () => {
      if (document.visibilityState === "visible") refresh();
    };
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearInterval(t);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [refresh, pollMs]);

  // Data changes only when a sync lands, so the newest sync stamps are the reload signal.
  const version = useMemo(() => (health === null ? "" : health.companies.map((c) => `${c.companyId}:${c.lastSyncAt ?? ""}`).join("|")), [health]);
  const companies = useQuery(() => api.queryCompanies(), [version]);

  const listState = (kind: ListKind): ListState => {
    const s = listStates[kind];
    return s === undefined || s.scope !== route.scope ? freshListState(route.scope) : s;
  };
  const b = banner(health, route.scope, now());
  const isList = (LIST_PAGES as readonly string[]).includes(route.page);

  let page: ReactNode;
  if (route.page === "overview") page = <Overview api={api} scope={route.scope} version={version} now={now} />;
  else if (isList && route.id !== undefined) page = <DetailPage api={api} kind={route.page as ListKind} scope={route.scope} id={route.id} version={version} />;
  else if (isList) {
    const kind = route.page as ListKind;
    page = <ListPage api={api} kind={kind} scope={route.scope} state={listState(kind)} onState={(s) => setListStates((m) => ({ ...m, [kind]: s }))} version={version} />;
  } else if (route.page === "reports") page = <Reports api={api} scope={route.scope} version={version} />;
  else if (route.page === "sync") page = <SyncPage health={health} scope={route.scope} now={now} />;
  else if (route.page === "agent" && agent !== undefined) page = <section><h1>Agent</h1>{agent}</section>;
  else page = <Overview api={api} scope={route.scope} version={version} now={now} />;

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      {navOpen && <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onClick={() => setNavOpen(false)} />}
      <aside
        className={cn(
          "fixed inset-y-0 left-0 z-50 flex h-full w-64 select-none flex-col border-r border-sidebar-border bg-sidebar transition-transform md:relative md:z-20 md:shrink-0 md:translate-x-0",
          navOpen ? "translate-x-0" : "-translate-x-full",
        )}
      >
        <button type="button" onClick={() => setNavOpen(false)} aria-label="Close navigation" className="absolute right-3 top-3 size-7 border-0 bg-transparent p-0 shadow-none md:hidden">
          <X className="size-4" />
        </button>
        <div className="flex items-center gap-2 border-b border-sidebar-border px-4 py-3.5">
          <div className="grid size-7 place-items-center rounded-lg bg-primary text-sm font-bold text-primary-foreground">T</div>
          <div className="brand">TallySync</div>
        </div>
        <label className="grid gap-1 border-b border-sidebar-border px-4 py-3 text-xs text-muted-foreground">
          Company
          <select
            aria-label="Company"
            className="h-8 w-full text-sm text-foreground"
            value={String(route.scope)}
            onChange={(e) => {
              const v = e.target.value;
              window.location.hash = hrefFor({ scope: v === "all" ? "all" : Number(v), page: route.page });
            }}
          >
            <option value="all">All companies</option>
            {(companies.data ?? []).map((c) => (
              <option key={c.id} value={String(c.id)}>{c.name}</option>
            ))}
          </select>
        </label>
        <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 py-2">
          {NAV.filter((n) => n.page !== "agent" || agent !== undefined).map((n) => {
            const active = route.page === n.page;
            return (
              <a
                key={n.page}
                href={hrefFor({ scope: route.scope, page: n.page })}
                aria-current={active ? "page" : undefined}
                onClick={() => setNavOpen(false)}
                className={cn("mb-0.5 flex items-center gap-2.5 rounded-md px-2 py-1.5 text-sm no-underline", active ? "bg-primary/10 font-medium text-primary" : "text-sidebar-foreground hover:bg-sidebar-accent")}
              >
                <n.icon className="size-4 shrink-0" />
                <span className="truncate">{n.label}</span>
              </a>
            );
          })}
        </nav>
        <div className="flex items-center justify-between gap-2 border-t border-sidebar-border px-4 py-3">
          <p className="m-0 text-xs text-muted-foreground">Reads from Tally. Changes nothing in your books.</p>
          <button type="button" onClick={toggleTheme} aria-label={theme === "dark" ? "Switch to light" : "Switch to dark"} className="size-8 shrink-0 border-0 bg-transparent p-0 text-muted-foreground shadow-none hover:bg-sidebar-accent">
            {theme === "dark" ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </button>
        </div>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <header className="flex h-12 shrink-0 items-center border-b border-border px-3 md:hidden">
          <button type="button" onClick={() => setNavOpen(true)} aria-label="Open navigation" className="size-8 border-0 bg-transparent p-0 shadow-none">
            <Menu className="size-4" />
          </button>
          <span className="ml-2 text-sm font-semibold">TallySync</span>
        </header>
        <main className="flex-1 overflow-auto px-6 py-5 md:px-8">
          <div data-testid="freshness" role="status" className={`banner ${b.cls}`}>{b.text}</div>
          {companies.error !== null && <p role="alert" className="error">{companies.error}</p>}
          {page}
        </main>
      </div>
    </div>
  );
}

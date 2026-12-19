import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ListKind, SyncHealth } from "../../main/query/types";
import type { QueryBridge } from "./bridge";
import { DetailPage } from "./DetailPage";
import { formatAgo } from "./format";
import { freshListState, ListPage, type ListState } from "./ListPage";
import { Overview } from "./Overview";
import { hrefFor, LIST_PAGES, parseHash, type Page, type Route } from "./route";
import { SyncPage } from "./SyncPage";
import { useQuery } from "./useQuery";

const NAV: { page: Page; label: string }[] = [
  { page: "overview", label: "Overview" },
  { page: "ledgers", label: "Ledgers" },
  { page: "vouchers", label: "Vouchers" },
  { page: "stock-items", label: "Stock items" },
  { page: "purchase-orders", label: "Purchase orders" },
  { page: "sync", label: "Sync health" },
  { page: "agent", label: "Agent" },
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
  } else if (route.page === "sync") page = <SyncPage health={health} scope={route.scope} now={now} />;
  else if (route.page === "agent" && agent !== undefined) page = <section><h1>Agent</h1>{agent}</section>;
  else page = <Overview api={api} scope={route.scope} version={version} now={now} />;

  return (
    <div className="dash">
      <aside className="side">
        <div className="brand">TallySync</div>
        <label className="field-inline">
          <span className="muted">Company</span>
          <select
            aria-label="Company"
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
        <nav aria-label="Main">
          {NAV.filter((n) => n.page !== "agent" || agent !== undefined).map((n) => (
            <a key={n.page} href={hrefFor({ scope: route.scope, page: n.page })} aria-current={route.page === n.page ? "page" : undefined}>
              {n.label}
            </a>
          ))}
        </nav>
        <p className="note">Reads from Tally. Changes nothing in your books.</p>
      </aside>
      <main className="main">
        <div data-testid="freshness" role="status" className={`banner ${b.cls}`}>{b.text}</div>
        {companies.error !== null && <p role="alert" className="error">{companies.error}</p>}
        {page}
      </main>
    </div>
  );
}

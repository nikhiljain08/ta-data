import type { ListKind, Scope } from "../../main/query/types";

export type Page = "overview" | ListKind | "reports" | "sync" | "agent";
export interface Route {
  scope: Scope;
  page: Page;
  /** Detail view of one row (lists only). */
  id?: number;
}

export const LIST_PAGES: readonly ListKind[] = ["ledgers", "vouchers", "stock-items", "purchase-orders"];
const PAGES: readonly Page[] = ["overview", ...LIST_PAGES, "reports", "sync", "agent"];

const DEFAULT: Route = { scope: "all", page: "overview" };

/** `#/c/<company id | all>/<page>[/<row id>]`. Anything odd falls back to the overview, never throws. */
export function parseHash(hash: string): Route {
  const m = /^#?\/c\/([^/]+)\/?([^/]*)\/?([^/]*)$/.exec(hash);
  if (m === null) return { ...DEFAULT };
  const rawScope = m[1] ?? "";
  let scope: Scope;
  if (rawScope === "all") scope = "all";
  else if (/^\d+$/.test(rawScope)) scope = Number(rawScope);
  else return { ...DEFAULT };
  const page = PAGES.find((p) => p === m[2]);
  if (page === undefined) return { scope, page: "overview" };
  const id = m[3] ?? "";
  if (id !== "" && /^\d+$/.test(id) && (LIST_PAGES as readonly string[]).includes(page)) return { scope, page, id: Number(id) };
  return { scope, page };
}

export function hrefFor(r: Route): string {
  return `#/c/${r.scope}/${r.page}${r.id === undefined ? "" : `/${r.id}`}`;
}

export function mergeParams(current: string, patch: Record<string, string | null>): string {
  const p = new URLSearchParams(current);
  for (const [k, v] of Object.entries(patch)) {
    if (v === null || v === "") p.delete(k);
    else p.set(k, v);
  }
  return p.toString();
}

export function pickOne<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((a) => a === value) ?? fallback;
}

export interface ListState {
  q: string;
  sort: string;
  dir: "asc" | "desc";
  /** 0-based. The URL's `page=1` is the first page. */
  page: number;
  pageSize: number;
}

export const SEARCH_MAX = 100;
export const PAGE_SIZES = [25, 50, 100, 200] as const;
const PAGE_MAX = 100_000;

/** Reads a list's state from the URL. Anything unknown or malformed falls back to the default, never an error. */
export function parseListState(
  sp: URLSearchParams,
  o: { sortable: readonly string[]; defaultSort: string; defaultDir?: "asc" | "desc"; pageSizes?: readonly number[] },
): ListState {
  const defaultDir = o.defaultDir ?? "asc";
  const sizes = o.pageSizes ?? PAGE_SIZES;
  const sortParam = sp.get("sort");
  const sort = sortParam !== null && o.sortable.includes(sortParam) ? sortParam : o.defaultSort;
  const dirParam = sp.get("dir");
  const dir = dirParam === "asc" || dirParam === "desc" ? dirParam : sort === o.defaultSort ? defaultDir : "asc";
  const pageRaw = sp.get("page");
  const pageNo = pageRaw !== null && /^\d{1,6}$/.test(pageRaw) ? Number(pageRaw) : 1;
  const sizeRaw = Number(sp.get("pageSize"));
  return {
    q: (sp.get("q") ?? "").trim().slice(0, SEARCH_MAX),
    sort,
    dir,
    page: Math.min(Math.max(pageNo, 1), PAGE_MAX) - 1,
    pageSize: sizes.includes(sizeRaw) ? sizeRaw : sizes.includes(50) ? 50 : (sizes[0] as number),
  };
}

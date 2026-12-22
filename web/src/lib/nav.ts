import { reportBySlug } from "@/lib/reports/catalog";

export interface Crumb {
  label: string;
  /** Missing on the last one: that is the page you are on. */
  href?: string;
}

/** The one place that names the pages: the sidebar and the breadcrumb both use it, so they cannot disagree. */
export const PAGE_LABEL = {
  "/": "Dashboard", "/analytics": "Analytics", "/ledgers": "Ledgers", "/vouchers": "Vouchers", "/reports": "Reports", "/import": "Import",
  "/customers": "Customers", "/suppliers": "Suppliers", "/stock": "Stock items", "/purchase-orders": "Purchase orders",
  "/sync": "Sync Center", "/companies": "Companies", "/settings": "Settings",
} as const;
export type PagePath = keyof typeof PAGE_LABEL;

const DETAIL: Record<string, { list: PagePath; label: string }> = {
  voucher: { list: "/vouchers", label: "Voucher" },
  ledger: { list: "/ledgers", label: "Ledger" },
  "stock-item": { list: "/stock", label: "Stock item" },
  "purchase-order": { list: "/purchase-orders", label: "Purchase order" },
};

const isPage = (p: string): p is PagePath => Object.hasOwn(PAGE_LABEL, p);
const detailOf = (segment: string) => (Object.hasOwn(DETAIL, segment) ? DETAIL[segment] : undefined);

/** The menu entry a path belongs to; null when there is none. */
export function pageOf(pathname: string): PagePath | null {
  const first = pathname.split("/")[1] ?? "";
  const detail = detailOf(first);
  if (detail) return detail.list;
  const page = `/${first}`;
  return isPage(page) ? page : null;
}

export const isActiveNav = (href: string, pathname: string): boolean => pageOf(pathname) === href;

export function crumbs(pathname: string): Crumb[] {
  const [, first = "", second] = pathname.split("/");
  const page = pageOf(pathname);
  if (page === "/") return [{ label: PAGE_LABEL["/"] }];
  const home: Crumb = { label: PAGE_LABEL["/"], href: "/" };
  if (page === null) return [home, { label: "Page not found" }];
  const parent: Crumb = { label: PAGE_LABEL[page], href: page };
  const detail = detailOf(first);
  if (detail) return [home, parent, { label: detail.label }];
  if (page === "/reports" && second) return [home, parent, { label: reportBySlug(second)?.title ?? "Page not found" }];
  return [home, { label: PAGE_LABEL[page] }];
}

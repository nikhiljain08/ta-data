import Link from "next/link";
import type { ReactNode } from "react";
import { listHref, type ListParams } from "@/lib/v2/lists";
import { PAGE_SIZE } from "@/lib/v2/paging";

export type Column<T> = {
  key: string;
  header: string;
  sortable?: boolean;
  align?: "right";
  cell: (row: T) => ReactNode;
};

// Server component: the page, search and sort live in the URL, so each view is a plain link.
export async function DataTable<T extends { id: string }>({
  columns,
  loadPage,
  params,
  basePath,
  noun,
  searchPlaceholder = "Search",
  searchable = true,
  footer,
}: {
  columns: Column<T>[];
  loadPage: (p: ListParams) => Promise<{ rows: T[]; total: number }>;
  params: ListParams;
  basePath: string;
  noun: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  footer?: (rows: T[]) => ReactNode;
}) {
  const { rows, total } = await loadPage(params);
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const at = (page: number) => listHref(basePath, { ...params, page });
  const link = "text-primary hover:underline";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{`${total.toLocaleString("en-IN")} ${noun}`}</p>
        <form method="get" action={basePath} className="flex items-center gap-2">
          {params.sort && <input type="hidden" name="sort" value={params.sort} />}
          {params.sort && <input type="hidden" name="dir" value={params.dir} />}
          {searchable && <input
            name="q"
            defaultValue={params.q}
            placeholder={searchPlaceholder}
            aria-label="Search"
            className="h-8 w-56 rounded-md border border-border bg-background px-2 text-sm"
          />}
          {searchable && <button type="submit" className="h-8 rounded-md border border-border px-3 text-sm">Search</button>}
        </form>
      </div>

      {rows.length === 0 ? (
        <p className="rounded-lg border border-border p-6 text-sm text-muted-foreground">{`No ${noun} found.`}</p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-left text-xs text-muted-foreground">
              <tr>
                {columns.map((c) => (
                  <th key={c.key} className={`px-3 py-2 font-medium ${c.align === "right" ? "text-right" : ""}`}>
                    {c.sortable ? (
                      <Link
                        href={listHref(basePath, {
                          ...params,
                          page: 0,
                          sort: c.key,
                          dir: params.sort === c.key && params.dir === "asc" ? "desc" : "asc",
                        })}
                        className="hover:underline"
                      >
                        {c.header}
                      </Link>
                    ) : (
                      c.header
                    )}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  {columns.map((c) => (
                    <td key={c.key} className={`px-3 py-2 ${c.align === "right" ? "text-right tabular-nums" : ""}`}>
                      {c.cell(r)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {footer && rows.length > 0 && <p className="text-xs text-muted-foreground">{footer(rows)}</p>}

      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{`Page ${params.page + 1} of ${pages}`}</span>
        <span className="flex gap-3">
          {params.page > 0 && <Link href={at(0)} className={link}>First</Link>}
          {params.page > 0 && <Link href={at(params.page - 1)} className={link}>Previous</Link>}
          {params.page + 1 < pages && <Link href={at(params.page + 1)} className={link}>Next</Link>}
          {params.page + 1 < pages && <Link href={at(pages - 1)} className={link}>Last</Link>}
        </span>
      </div>
    </div>
  );
}

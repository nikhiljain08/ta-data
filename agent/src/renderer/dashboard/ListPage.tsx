import { Search } from "lucide-react";
import { useState } from "react";
import { Button } from "../ui/button";
import type { ListKind, ListRequest, Scope, SortDir } from "../../main/query/types";
import type { QueryBridge } from "./bridge";
import { COLUMNS, TITLES, TOTAL_LABEL } from "./columns";
import { formatMoney } from "./format";
import { useQuery } from "./useQuery";

export interface ListState {
  scope: Scope;
  q: string;
  page: number;
  sort?: string;
  dir?: SortDir;
}
export const freshListState = (scope: Scope): ListState => ({ scope, q: "", page: 0 });

const PAGE_SIZE = 50;

interface Props {
  api: QueryBridge;
  kind: ListKind;
  scope: Scope;
  state: ListState;
  onState: (s: ListState) => void;
  /** Changes when a sync lands: the list loads again. */
  version: string;
}

export function ListPage({ api, kind, scope, state, onState, version }: Props) {
  const [draft, setDraft] = useState(state.q);
  const req: ListRequest = { kind, company: scope, page: state.page, pageSize: PAGE_SIZE };
  if (state.q !== "") req.q = state.q;
  if (state.sort !== undefined) {
    req.sort = state.sort;
    if (state.dir !== undefined) req.dir = state.dir;
  }
  const { data, error, loading } = useQuery(() => api.queryList(req), [kind, scope, state.q, state.page, state.sort, state.dir, version]);
  const cols = COLUMNS[kind];
  const sortable = new Set(data?.sortable ?? []);
  const set = (patch: Partial<ListState>) => onState({ ...state, ...patch });
  const clickSort = (key: string) => {
    if (state.sort === key) set({ dir: state.dir === "asc" ? "desc" : "asc", page: 0 });
    else set({ sort: key, dir: "asc", page: 0 });
  };

  return (
    <section>
      <h1>{TITLES[kind]}</h1>
      {data !== null && <p className="muted -mt-2 mb-2">{`${data.total.toLocaleString("en-IN")} ${TITLES[kind].toLowerCase()}`}</p>}
      <form
        role="search"
        className="search"
        onSubmit={(e) => {
          e.preventDefault();
          set({ q: draft.trim(), page: 0 });
        }}
      >
        <input type="search" aria-label="Search" placeholder="Search" maxLength={100} value={draft} onChange={(e) => setDraft(e.target.value)} />
        <Button type="submit" variant="outline"><Search />Search</Button>
      </form>
      {error !== null && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {error === null && data === null && loading && <p className="muted">Loading</p>}
      {data !== null && data.total === 0 && <p className="muted">{state.q !== "" ? "No rows match your search." : "Nothing here yet."}</p>}
      {data !== null && data.total > 0 && (
        <>
          <table className="data">
            <thead>
              <tr>
                {scope === "all" && <th scope="col">Company</th>}
                {cols.map((c) => {
                  const on = state.sort === c.key;
                  return (
                    <th key={c.key} scope="col" className={c.right ? "right" : undefined} aria-sort={on ? (state.dir === "desc" ? "descending" : "ascending") : undefined}>
                      {sortable.has(c.key) ? (
                        <button type="button" className="sort" onClick={() => clickSort(c.key)}>
                          {c.label}
                          <span aria-hidden="true">{on ? (state.dir === "desc" ? " \u25bc" : " \u25b2") : ""}</span>
                        </button>
                      ) : (
                        c.label
                      )}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {data.rows.map((r) => (
                <tr key={String(r["id"])}>
                  {scope === "all" && <td>{String(r["company_name"] ?? "")}</td>}
                  {cols.map((c) => (
                    <td key={c.key} className={c.right ? "right" : undefined}>
                      {c.cell(r, scope)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pager">
            <span>{`${data.page * data.pageSize + 1}\u2013${Math.min(data.total, data.page * data.pageSize + data.rows.length)} of ${data.total}`}</span>
            <Button variant="outline" size="sm" disabled={state.page === 0} onClick={() => set({ page: state.page - 1 })}>
              Previous
            </Button>
            <Button variant="outline" size="sm" disabled={(state.page + 1) * data.pageSize >= data.total} onClick={() => set({ page: state.page + 1 })}>
              Next
            </Button>
          </div>
          {data.totals.length > 0 && (
            <p data-testid="list-totals" className="totals">
              {TOTAL_LABEL[kind]}:{" "}
              {data.totals.map((t, i) => (
                <span key={t.currency}>
                  {i > 0 && " \u00b7 "}
                  <strong>{formatMoney(t.amount, t.currency)}</strong>
                </span>
              ))}
            </p>
          )}
        </>
      )}
    </section>
  );
}

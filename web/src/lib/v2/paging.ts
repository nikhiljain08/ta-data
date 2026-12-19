export const PAGE_SIZE = 50;

export function pageRange(page: number, size = PAGE_SIZE): [number, number] {
  const p = Number.isFinite(page) && page > 0 ? Math.floor(page) : 0;
  return [p * size, p * size + size - 1];
}

type Ranged = {
  range(from: number, to: number): PromiseLike<{
    data: unknown[] | null;
    count: number | null;
    error: { message: string } | null;
  }>;
};

// The caller builds the query with `select(cols, { count: "exact" })`; a missing count is a bug
// (the table would show no total), so it throws instead of guessing.
export async function listPage<T>(q: Ranged, page: number): Promise<{ rows: T[]; total: number }> {
  const [from, to] = pageRange(page);
  const { data, count, error } = await q.range(from, to);
  if (error) throw new Error(error.message);
  if (count === null) throw new Error("listPage needs select(..., { count: 'exact' })");
  return { rows: (data ?? []) as T[], total: count };
}

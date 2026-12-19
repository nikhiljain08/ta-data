import type { PreloadApi, QueryReply } from "../../main/ipc";

/** The read-only part of the preload bridge: the only thing the dashboard may call. */
export type QueryBridge = Pick<PreloadApi, "queryCompanies" | "queryKpis" | "queryList" | "queryDetail" | "querySyncHealth">;

export class QueryError extends Error {}

export function unwrap<T>(r: QueryReply<T>): T {
  if (r.ok) return r.data;
  throw new QueryError(r.error);
}

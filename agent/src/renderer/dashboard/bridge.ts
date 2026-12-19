import type { QueryReply } from "../../main/agent-api";
import type { CompanyInfo, Detail, DetailRequest, KpiResult, ListRequest, ListResult, Scope, SyncHealth } from "../../main/query/types";

/** The read-only requests the dashboard makes. */
export interface QueryBridge {
  queryCompanies(): Promise<QueryReply<CompanyInfo[]>>;
  queryKpis(req: { company: Scope }): Promise<QueryReply<KpiResult>>;
  queryList(req: ListRequest): Promise<QueryReply<ListResult>>;
  queryDetail(req: DetailRequest): Promise<QueryReply<Detail | null>>;
  querySyncHealth(req?: { staleAfterMs?: number }): Promise<QueryReply<SyncHealth>>;
}

export class QueryError extends Error {}

export function unwrap<T>(r: QueryReply<T>): T {
  if (r.ok) return r.data;
  throw new QueryError(r.error);
}

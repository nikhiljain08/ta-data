import { MIGRATIONS } from "../store/migrations";
import { openReadOnlyDb, Sql } from "./db";
import { detail } from "./details";
import { STALE_AFTER_MS_DEFAULT, syncHealth } from "./health";
import { kpis, listCompanies } from "./kpis";
import { list } from "./lists";
import { report } from "./reports";
import { groupSums, monthly } from "./summary";
import type { CompanyInfo, Detail, DetailRequest, GroupSum, KpiResult, MonthlyRow, ListRequest, ListResult, QueryApi, ReportRequest, ReportResult, Scope, SyncHealth } from "./types";
import { parseDetailRequest, parseKpiRequest, parseListRequest, parseReportRequest, parseStaleAfter } from "./validate";

export { QueryInputError } from "./validate";
export { openReadOnlyDb } from "./db";
export type * from "./types";

export interface ReaderOptions {
  path: string;
  /** 64 hex chars, the same key the writer uses. */
  keyHex: string;
  /** Tests only: the clock for the financial year and freshness. */
  now?: () => Date;
}

/**
 * Read-only queries over the local store. The class holds a read-only connection in a true private field and has
 * no method that takes SQL: every request is validated, every statement is fixed text with bound parameters.
 */
class Queries implements QueryApi {
  readonly #sql: Sql;
  readonly #now: () => Date;

  constructor(sql: Sql, now: () => Date) {
    this.#sql = sql;
    this.#now = now;
  }

  companies(): CompanyInfo[] {
    return listCompanies(this.#sql);
  }

  kpis(req: { company: Scope }): KpiResult {
    return kpis(this.#sql, this.#now(), parseKpiRequest(req).company);
  }

  list(req: ListRequest): ListResult {
    return list(this.#sql, parseListRequest(req));
  }

  detail(req: DetailRequest): Detail | null {
    return detail(this.#sql, parseDetailRequest(req));
  }

  syncHealth(req?: { staleAfterMs?: number }): SyncHealth {
    return syncHealth(this.#sql, this.#now(), parseStaleAfter(req, STALE_AFTER_MS_DEFAULT));
  }

  groupSums(req: { company: Scope }): GroupSum[] {
    return groupSums(this.#sql, parseKpiRequest(req).company);
  }

  monthly(req: { company: Scope }): MonthlyRow[] {
    return monthly(this.#sql, this.#now(), parseKpiRequest(req).company);
  }

  report(req: ReportRequest): ReportResult {
    return report(this.#sql, parseReportRequest(req), this.#now());
  }

  close(): void {
    this.#sql.close();
  }
}

/** Open after the writer (`openStore`) has created and migrated the file. */
export function openReader(o: ReaderOptions): QueryApi & { close(): void } {
  const sql = new Sql(openReadOnlyDb(o.path, o.keyHex));
  if (sql.version() < MIGRATIONS.length) {
    sql.close();
    throw new Error("the local database is not ready: its schema is older than this app expects");
  }
  return new Queries(sql, o.now ?? (() => new Date()));
}

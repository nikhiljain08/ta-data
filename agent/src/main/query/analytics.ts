import type { Sql } from "./db";
import type { ParsedReport } from "./validate";
import type { AnalyticsResult } from "./types";

export function analytics(_sql: Sql, _p: ParsedReport, _now: Date): AnalyticsResult {
  throw new Error("not implemented");
}

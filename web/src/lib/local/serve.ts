import { NextResponse, type NextRequest } from "next/server";
import { agentCall } from "./client";
import { num, type AgentCompany, type AgentList, type AgentRow } from "./adapt";

export type Scope = number | "all";
export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });

export const getCompanies = () => agentCall<AgentCompany[]>("companies");

// The pages name a company by its name (?company=...); the agent knows ids. Unknown name = nothing.
export async function scopeOf(req: NextRequest): Promise<{ scope: Scope | null; companies: AgentCompany[] }> {
  const companies = await getCompanies();
  const name = req.nextUrl.searchParams.get("company");
  if (!name) return { scope: "all", companies };
  const c = companies.find((x) => x.name === name);
  return { scope: c ? c.id : null, companies };
}

const PAGE = 200;
// The pages filter and sort in the browser, so a list comes whole, up to a cap that keeps one request bounded.
export async function listAll(kind: string, scope: Scope, o: { q?: string; sort?: string; dir?: "asc" | "desc"; cap?: number } = {}): Promise<AgentRow[]> {
  const cap = o.cap ?? 2000;
  const out: AgentRow[] = [];
  for (let page = 0; out.length < cap; page++) {
    const r = await agentCall<AgentList>("list", { kind, company: scope, page, pageSize: PAGE, q: o.q ?? "", ...(o.sort ? { sort: o.sort, dir: o.dir ?? "asc" } : {}) });
    out.push(...r.rows);
    if (r.rows.length < PAGE || out.length >= r.total) break;
  }
  return out.slice(0, cap);
}

export const companyName = (companies: AgentCompany[], id: unknown): string => companies.find((c) => c.id === num(id))?.name ?? "";

export function guard<A extends unknown[]>(fn: (...a: A) => Promise<Response>) {
  return async (...a: A): Promise<Response> => {
    try {
      return await fn(...a);
    } catch (e) {
      return json({ error: e instanceof Error ? e.message : "failed" }, 502);
    }
  };
}

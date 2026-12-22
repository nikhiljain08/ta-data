import { compareVersions } from "../update-info";
import type { ComponentId, HeldBack, Installed, PlanItem } from "./check";

/** Constraint forms: ">=3", ">3", "<=3", "<3", "=3". Same rule as release-service/functions/check-update/plan.ts. */
export function satisfies(have: number | undefined, constraint: string): boolean {
  const m = /^(>=|<=|>|<|=)\s*(\d+)$/.exec(constraint);
  if (m === null || have === undefined) return false;
  const n = Number(m[2]);
  switch (m[1]) {
    case ">=": return have >= n;
    case "<=": return have <= n;
    case ">": return have > n;
    case "<": return have < n;
    default: return have === n;
  }
}

/**
 * What of the server's plan can really be applied here. The server is not trusted to be right: nothing older than what runs,
 * nothing that failed here before, and nothing that needs a part this computer does not have. The runtime comes only with the installer.
 */
export function usablePlan(plan: PlanItem[], o: { installed: Installed; runtimeApi: number; agentApi: number; rejected: (id: ComponentId, version: string) => boolean }): { plan: PlanItem[]; heldBack: HeldBack[] } {
  const out: PlanItem[] = [];
  const heldBack: HeldBack[] = [];
  const have: Record<string, number> = { runtime_api: o.runtimeApi, agent_api: o.agentApi };
  for (const id of ["runtime", "agent", "web"] as const) {
    const item = plan.find((p) => p.component === id);
    if (item === undefined) continue;
    const hold = (reason: string): void => void heldBack.push({ component: id, version: item.version, reason });
    const now = o.installed[id];
    if (typeof now === "string" && compareVersions(item.version, now) <= 0) continue;
    if (id === "runtime") { hold("comes with a new installer"); continue; }
    if (o.rejected(id, item.version)) { hold("did not start correctly on this computer"); continue; }
    const missing = Object.entries(item.requires).find(([cap, want]) => !satisfies(have[cap], want));
    if (missing !== undefined) { hold(`needs ${missing[0]} ${missing[1]}`); continue; }
    if (id === "agent" && item.provides["agent_api"] !== undefined) have["agent_api"] = item.provides["agent_api"];
    out.push(item);
  }
  return { plan: out, heldBack };
}

import type { QueryReply, StatePayload } from "../../main/agent-api";
import type { ActivityEntry } from "../../main/activity";
import type { AgentBridge } from "../App";

const SIGNED_OUT = "Signed out. Open the dashboard again from the TallySync tray icon.";
const DOWN = "TallySync is not running. Start it, then reload.";

/** The website's only way to reach the agent: fetch to its own origin, cookie sent automatically. */
export function createWebBridge(base: string = ""): AgentBridge {
  const call = async <T>(name: string, body?: unknown, method: "GET" | "POST" = "POST"): Promise<QueryReply<T>> => {
    try {
      const res = await fetch(`${base}/api/${name}`, {
        method,
        credentials: "same-origin",
        ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) } : {}),
      });
      if (res.status === 401) return { ok: false, error: SIGNED_OUT };
      return (await res.json()) as QueryReply<T>;
    } catch {
      return { ok: false, error: DOWN };
    }
  };
  return {
    queryCompanies: () => call("companies"),
    queryKpis: (req) => call("kpis", req),
    queryList: (req) => call("list", req),
    queryDetail: (req) => call("detail", req),
    querySyncHealth: (req) => call("sync-health", req),
    getState: () => call<StatePayload>("state", undefined, "GET"),
    getActivity: () => call<ActivityEntry[]>("activity", undefined, "GET"),
    act: (name, body) => call(name, body),
  };
}

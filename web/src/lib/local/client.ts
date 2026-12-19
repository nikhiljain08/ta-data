import { headers } from "next/headers";

// Server side only. The agent (127.0.0.1) is the single source of data; the token is handed to this process by the agent.
type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export class AgentError extends Error {}

export async function agentCall<T>(name: string, body?: unknown): Promise<T> {
  const secret = process.env.TALLYSYNC_PROXY_SECRET;
  if (secret) {
    // This process listens on a private port; only the agent's front door (PIN checked) adds this header.
    if ((await headers()).get("x-tallysync-proxy") !== secret) throw new AgentError("Not signed in");
  }
  const base = process.env.AGENT_API_URL ?? "http://127.0.0.1:47650";
  const res = await fetch(`${base}/api/${name}`, {
    method: "POST",
    cache: "no-store",
    headers: {
      "Content-Type": "application/json",
      Origin: new URL(base).origin,
      Authorization: `Bearer ${process.env.AGENT_API_TOKEN ?? ""}`,
    },
    body: JSON.stringify(body ?? {}),
  });
  if (!res.ok) throw new AgentError(`The agent answered ${res.status}`);
  const r = (await res.json()) as Reply<T>;
  if (!r.ok) throw new AgentError(r.error);
  return r.data;
}

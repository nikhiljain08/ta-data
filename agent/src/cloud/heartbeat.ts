import type { FetchLike } from "./uploader";

/** Cloud only. This file must never be pointed at Tally. */
export interface AgentSettings {
  paused: boolean;
  companies: { guid: string; sync: boolean }[];
}

export interface HeartbeatOptions {
  baseUrl: string;
  token: () => string;
  version: string;
  /** Defaults to the global fetch; tests pass a fake cloud. */
  fetch?: FetchLike;
}

export class Heartbeat {
  private readonly doFetch: FetchLike;
  private readonly url: string;

  constructor(private readonly o: HeartbeatOptions) {
    this.doFetch = o.fetch ?? ((url, init) => fetch(url, init));
    this.url = `${o.baseUrl.replace(/\/+$/, "")}/heartbeat`;
  }

  async tick(companies: { guid: string; name: string }[]): Promise<AgentSettings> {
    let res: Response;
    try {
      res = await this.doFetch(this.url, {
        method: "POST",
        headers: { authorization: `Bearer ${this.o.token()}`, "content-type": "application/json" },
        body: JSON.stringify({ version: this.o.version, companies }),
      });
    } catch {
      // The original message can echo the token or URL, so it is dropped.
      throw new Error("Cannot reach the cloud for the heartbeat.");
    }
    const status = res.status;
    if (status === 401) {
      void res.body?.cancel().catch(() => {});
      throw new Error("token rejected");
    }
    if (status >= 500) throw new Error(`The cloud is unavailable (status ${status}).`);
    if (status !== 200) throw new Error(`The cloud rejected the heartbeat (status ${status}).`);
    return parseSettings(await res.json().catch(() => null));
  }
}

/** Rule 0: pick the two known fields and nothing else. The cloud can never send instructions. */
function parseSettings(body: unknown): AgentSettings {
  const bad = () => new Error("Unexpected heartbeat response from the cloud.");
  const obj = (v: unknown): Record<string, unknown> | null => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : null);
  const s = obj(obj(body)?.settings);
  if (!s || typeof s.paused !== "boolean" || !Array.isArray(s.companies)) throw bad();
  const companies = s.companies.map((c) => {
    const o = obj(c);
    if (!o || typeof o.guid !== "string" || typeof o.sync !== "boolean") throw bad();
    return { guid: o.guid, sync: o.sync };
  });
  return { paused: s.paused, companies };
}

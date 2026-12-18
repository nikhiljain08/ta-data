import { registerSecret } from "../log";
import type { TokenStore } from "./tokens";
import type { FetchLike } from "./uploader";

/** Cloud only. This file must never be pointed at Tally. */
export interface PairOptions {
  /** Defaults to the global fetch; tests pass a fake cloud. */
  fetch?: FetchLike;
  /** Written only after the cloud accepts the code. */
  store?: TokenStore;
}

export async function pair(baseUrl: string, code: string, deviceName: string, o: PairOptions = {}): Promise<{ agentId: string; token: string }> {
  const doFetch: FetchLike = o.fetch ?? ((url, init) => fetch(url, init));
  let res: Response;
  try {
    res = await doFetch(`${baseUrl.replace(/\/+$/, "")}/pair`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code, device_name: deviceName }),
    });
  } catch {
    // The original message can echo request details, so it is dropped.
    throw new Error("Cannot reach the cloud. Check the internet connection and try again.");
  }
  const status = res.status;
  if (status === 400) {
    void res.body?.cancel().catch(() => {});
    throw new Error("The code is invalid, already used or expired. Get a new code and try again.");
  }
  if (status === 429) throw new Error("Too many attempts. Wait a minute and try again.");
  if (status >= 500) throw new Error(`The cloud is unavailable right now (status ${status}). Try again later.`);
  if (status !== 200) throw new Error(`Pairing was rejected by the cloud (status ${status}).`);

  const body: unknown = await res.json().catch(() => null);
  const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  const { agent_id: agentId, token } = b;
  if (typeof agentId !== "string" || agentId === "" || typeof token !== "string" || token === "") {
    throw new Error("Unexpected pairing response from the cloud.");
  }
  registerSecret(token);
  if (o.store) {
    try {
      o.store.set(token);
    } catch {
      throw new Error("Could not save the token on this computer.");
    }
  }
  return { agentId, token };
}

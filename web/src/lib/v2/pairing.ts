export type PairResult =
  | { ok: true; code: string; expiresAt: number }
  | { ok: false; reason: "forbidden" | "failed" };

export function formatCode(code: string): string {
  const c = code.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return c.length === 8 ? `${c.slice(0, 4)}–${c.slice(4)}` : c;
}

// fetch is injected so tests need no network. Anon key and the user's own access token only.
// Nothing here logs: the code must not reach any log.
export function createPairCodeRequester(deps: {
  fetchImpl: typeof fetch;
  getAccessToken: () => Promise<string | null>;
  supabaseUrl: string;
  anonKey: string;
}) {
  return async function requestCode(orgId: string): Promise<PairResult> {
    try {
      const token = await deps.getAccessToken();
      if (!token) return { ok: false, reason: "failed" };
      const res = await deps.fetchImpl(`${deps.supabaseUrl}/functions/v1/pair-code`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, apikey: deps.anonKey, "content-type": "application/json" },
        body: JSON.stringify({ org_id: orgId }),
      });
      if (res.status === 403) return { ok: false, reason: "forbidden" };
      if (!res.ok) return { ok: false, reason: "failed" };
      const body = (await res.json()) as { code?: unknown; expires_at?: unknown };
      const expiresAt = typeof body.expires_at === "string" ? Date.parse(body.expires_at) : NaN;
      if (typeof body.code !== "string" || Number.isNaN(expiresAt)) return { ok: false, reason: "failed" };
      return { ok: true, code: body.code, expiresAt };
    } catch {
      return { ok: false, reason: "failed" };
    }
  };
}

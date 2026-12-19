// Public, read-only. Tells an installed agent (or the installer) which component versions to fetch.
// Configuration comes from the environment: SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are set by Supabase itself;
// RELEASES_BUCKET (default "releases") names the public bucket. Nothing is hard-coded here.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { ORDER, parseVersion, resolve, type Installed, type Row } from "./plan.ts";

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });

const NAME = /^[a-z][a-z0-9_-]{1,31}$/;

Deno.serve(async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "POST only" });
  const raw = await req.text();
  if (raw.length > 4096) return json(413, { ok: false, error: "Too large" });
  let body: { installed?: Record<string, unknown>; channel?: unknown; platform?: unknown };
  try {
    body = raw === "" ? {} : JSON.parse(raw);
  } catch {
    return json(400, { ok: false, error: "Bad JSON" });
  }
  const channel = body.channel ?? "stable";
  const platform = body.platform ?? "win-x64";
  if (typeof channel !== "string" || !NAME.test(channel) || typeof platform !== "string" || !NAME.test(platform)) return json(400, { ok: false, error: "Bad channel or platform" });
  const installed: Installed = {};
  for (const c of ORDER) {
    const v = body.installed?.[c];
    if (v === undefined || v === null) continue;
    if (typeof v !== "string" || parseVersion(v) === null) return json(400, { ok: false, error: `Bad version for ${c}` });
    installed[c] = v;
  }

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return json(500, { ok: false, error: "Not configured" });
  const db = createClient(url, key, { auth: { persistSession: false } });
  const { data, error } = await db.rpc("release_catalog", { p_channel: channel, p_platform: platform });
  if (error) return json(500, { ok: false, error: "Catalog unavailable" });

  const bucket = Deno.env.get("RELEASES_BUCKET") ?? "releases";
  const { plan, heldBack } = resolve((data ?? []) as Row[], installed);
  return json(200, {
    ok: true,
    channel,
    platform,
    plan: plan.map((r) => ({
      component: r.component,
      version: r.version,
      url: `${url}/storage/v1/object/public/${bucket}/${r.storage_path}`,
      size: Number(r.size_bytes),
      sha256: r.sha256,
      signature: r.signature,
      keyId: r.key_id,
      provides: r.provides,
      requires: r.requires,
      notes: r.notes,
    })),
    heldBack,
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
import { createWebBridge } from "../src/renderer/web/bridge";

afterEach(() => vi.unstubAllGlobals());

describe("web bridge", () => {
  it("posts JSON to its own origin with the cookie and returns the reply as is", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true, data: [] }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const r = await createWebBridge().queryKpis({ company: "all" });
    expect(r).toEqual({ ok: true, data: [] });
    expect(f).toHaveBeenCalledWith("/api/kpis", expect.objectContaining({ method: "POST", credentials: "same-origin", body: JSON.stringify({ company: "all" }) }));
  });
  it("state is a GET and actions are POSTs of JSON", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true, data: null }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const b = createWebBridge();
    await b.getState();
    expect(f).toHaveBeenLastCalledWith("/api/state", { method: "GET", credentials: "same-origin" });
    await b.act("choose-companies", { guids: ["g"] });
    expect(f).toHaveBeenLastCalledWith("/api/choose-companies", expect.objectContaining({ method: "POST", body: JSON.stringify({ guids: ["g"] }) }));
  });
  it("401 says to open the dashboard again", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 401 })));
    const r = await createWebBridge().queryCompanies();
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).toMatch(/Open the dashboard again/);
  });
  it("a network failure says TallySync is not running", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("failed"); }));
    expect(JSON.stringify(await createWebBridge().querySyncHealth())).toMatch(/not running/);
  });
});

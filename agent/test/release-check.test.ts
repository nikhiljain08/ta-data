import { describe, expect, it, vi } from "vitest";
import { compareVersions, getUpdateMode, isNewer, MANUAL_DOWNLOAD_URL, parseVersion } from "../src/main/update-info";
import { fetchLatestVersion, LATEST_RELEASE_API } from "../src/main/release-check";

describe("update-info", () => {
  it("parses tags and compares versions", () => {
    expect(parseVersion("v0.1.12")).toBe("0.1.12");
    expect(() => parseVersion("latest")).toThrow();
    expect(() => parseVersion("0.1.2-beta")).toThrow();
    expect(compareVersions("0.1.10", "0.1.9")).toBe(1);
    expect(compareVersions("0.1.2", "v0.1.2")).toBe(0);
    expect(compareVersions("0.1.2", "0.2.0")).toBe(-1);
    expect(isNewer("0.1.4", "0.1.3")).toBe(true);
    expect(isNewer("0.1.3", "0.1.3")).toBe(false);
    expect(isNewer("0.1.2", "0.1.3")).toBe(false);
  });
  it("defaults to manual when no mode was baked in (dev and tests)", () => {
    expect(getUpdateMode()).toBe("manual");
    expect(getUpdateMode("auto")).toBe("auto");
    expect(getUpdateMode("manual")).toBe("manual");
    expect(getUpdateMode("anything else")).toBe("manual");
  });
  it("the download url is our fixed release link", () => {
    expect(MANUAL_DOWNLOAD_URL).toBe("https://github.com/nikhiljain08/tallysync-downloads/releases/latest/download/TallySyncAgentSetup.exe");
    expect(LATEST_RELEASE_API).toBe("https://api.github.com/repos/nikhiljain08/tallysync-downloads/releases/latest");
  });
});

describe("fetchLatestVersion", () => {
  const ok = (body: unknown, status = 200) => vi.fn(async (..._a: unknown[]) => new Response(JSON.stringify(body), { status }));
  it("returns the tag without the v, sending a plain GET with no token, cookies or user data", async () => {
    const f = ok({ tag_name: "v0.1.7", html_url: "https://evil.example/x", assets: [{ browser_download_url: "https://evil.example/y.exe" }] });
    expect(await fetchLatestVersion(f)).toBe("0.1.7");
    const [url, init] = f.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(LATEST_RELEASE_API);
    expect(init.method ?? "GET").toBe("GET");
    expect(init.body).toBeUndefined();
    expect(init.credentials).toBe("omit");
    expect(Object.keys((init.headers ?? {}) as object).map((k) => k.toLowerCase()).sort()).toEqual(["accept"]);
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });
  it("fails on a non-200, bad JSON, a missing or bad tag, and a network error", async () => {
    await expect(fetchLatestVersion(ok({}, 404))).rejects.toThrow();
    await expect(fetchLatestVersion(ok({}, 403))).rejects.toThrow();
    await expect(fetchLatestVersion(ok({}))).rejects.toThrow();
    await expect(fetchLatestVersion(ok({ tag_name: 5 }))).rejects.toThrow();
    await expect(fetchLatestVersion(ok({ tag_name: "nightly" }))).rejects.toThrow();
    await expect(fetchLatestVersion(vi.fn(async () => new Response("not json")))).rejects.toThrow();
    await expect(fetchLatestVersion(vi.fn(async () => Promise.reject(new Error("offline"))))).rejects.toThrow();
  });
  it("error messages carry no raw text", async () => {
    await expect(fetchLatestVersion(vi.fn(async () => Promise.reject(new Error("secret Bearer abc12345"))))).rejects.toThrow(/^Could not check for updates\.$/);
  });
  it("uses a 10 second timeout", async () => {
    const spy = vi.spyOn(AbortSignal, "timeout");
    await fetchLatestVersion(ok({ tag_name: "v0.1.1" }));
    expect(spy).toHaveBeenCalledWith(10_000);
    spy.mockRestore();
  });
});

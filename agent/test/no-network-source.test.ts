import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const EXT = /\.(ts|tsx|js|mjs|cjs|mts|cts)$/;
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : EXT.test(p) ? [p] : [];
  });
const files = walk(SRC).map((p) => ({ rel: relative(SRC, p).split(sep).join("/"), text: readFileSync(p, "utf8") }));

/** Only these files may open network connections. */
const HTTP_ALLOWED = ["main/web/server.ts", "tally/client.ts"];
const FETCH_ALLOWED: string[] = ["main/release-check.ts", "renderer/web/bridge.ts"];
// main/web/server.ts (D61) is the dashboard website for this computer: it listens on 127.0.0.1 only (checked below). renderer/web/bridge.ts is its browser-side client and calls only its own origin.
// main/release-check.ts (D48, manual update mode) does one GET to the public GitHub releases API for our own downloads repo. No Tally address, no user or machine data.

const mod = (names: string) => new RegExp(`(?:from\\s*|import\\s*\\(\\s*|require\\s*\\(\\s*|import\\s+)["'\`](?:node:)?(?:${names})(?:/[a-z]+)?["'\`]`);
const hits = (re: RegExp, allowed: string[] = []) => files.filter((f) => re.test(f.text) && !allowed.includes(f.rel)).map((f) => f.rel);

describe("network access is confined to known files", () => {
  it("finds source files", () => expect(files.length).toBeGreaterThan(0));
  it("node:http is imported only by tally/client.ts and the local dashboard server", () => {
    expect(hits(mod("http"), HTTP_ALLOWED)).toEqual([]);
    expect(files.filter((f) => mod("http").test(f.text)).map((f) => f.rel)).toEqual(HTTP_ALLOWED);
  });
  it("the dashboard server listens on 127.0.0.1 only, never on all interfaces", () => {
    const server = files.find((f) => f.rel === "main/web/server.ts")!.text;
    const listens = [...server.matchAll(/\.listen\(([^)]*)\)/g)].map((m) => m[1]);
    expect(listens.length).toBe(1);
    expect(listens[0]).toContain('"127.0.0.1"');
    expect(server).not.toMatch(/0\.0\.0\.0|"::"|localhost["']\s*,\s*\(/);
  });
  it("the dashboard client talks only to its own origin", () => {
    const bridge = files.find((f) => f.rel === "renderer/web/bridge.ts")!.text;
    expect(bridge).not.toMatch(/https?:\/\//);
  });
  it("no other low-level network or process module is imported anywhere", () => {
    expect(hits(mod("https|http2|net|tls|dgram|dns|child_process|cluster|worker_threads|inspector|vm|undici|axios|node-fetch|got|ws|request"))).toEqual([]);
  });
  it("fetch / XMLHttpRequest / WebSocket / EventSource / sendBeacon only in allow-listed files", () => {
    expect(hits(/(?<![A-Za-z0-9_$.])fetch\s*\(|globalThis\.fetch|\bXMLHttpRequest\b|\bWebSocket\b|\bEventSource\b|sendBeacon/, FETCH_ALLOWED)).toEqual([]);
  });
  it("no electron net module use", () => {
    expect(hits(/\bnet\.(?:request|fetch)\s*\(|ClientRequest|\bnet\s*}\s*from\s*["']electron["']|electron["']\)\.net/)).toEqual([]);
  });
  it("no shell/process spawn calls", () => {
    expect(hits(/(?<![\w.$])(?:exec|execSync|execFile|spawn|spawnSync|fork)\s*\(/)).toEqual([]);
  });
});

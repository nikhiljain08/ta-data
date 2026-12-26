import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from "node:fs";
import type { IncomingMessage, ServerResponse } from "node:http";
import { createServer, type Server } from "node:https";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
// @ts-expect-error plain JavaScript without types
import { appIdentity, compile, compiler, configSource, shippedConfig } from "../scripts/installer-lib.mjs";
// @ts-expect-error plain JavaScript without types
import { describePackage, newKeyPair } from "../../release-service/scripts/publish-lib.mjs";

const AGENT = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (f: string): string => readFileSync(join(AGENT, "installer", f), "utf8");
const keys = newKeyPair() as { privateKeyPem: string; publicKeyBase64: string };
const config = { ...(appIdentity() as Record<string, string>), endpoint: "https://x.test/check", channel: "stable", platform: "win-x64", keys: [{ id: "k1", key: keys.publicKeyBase64 }] };

describe("what is built in", () => {
  it("comes from the agent's own files", async () => {
    const c = (await shippedConfig()) as Record<string, string>;
    expect(c["endpoint"]).toMatch(/^https:\/\/.+\/check-update$/);
    expect(c["runtimeUrl"]).toBe("https://github.com/nikhiljain08/tallysync-downloads/releases/download/v{version}/TallySyncAgentSetup.exe");
    expect(c["dataFolder"]).toBe("tallysync-agent");
  });
  it("refuses to build without a signing key, with an insecure address or with a value that could be code", () => {
    expect(() => configSource({ ...config, keys: [] })).toThrow(/signing key/);
    expect(() => configSource({ ...config, endpoint: "http://x.test/check" })).toThrow(/secure/);
    expect(() => configSource({ ...config, keys: [{ id: "k", key: "AAAA" }] })).toThrow(/32-byte/);
    expect(() => configSource({ ...config, channel: "a\nb" })).toThrow();
    expect(configSource({ ...config, channel: 'a"; evil(' })).toContain('@"a""; evil("');
  });
});

describe("Rule 0 and rights", () => {
  const code = readdirSync(join(AGENT, "installer")).filter((f) => f.endsWith(".cs")).map(src).join("\n");
  it("has nothing to do with Tally and writes no registry", () => {
    expect(code).not.toMatch(/tally\.ini|:9000|TallyPrime/i);
    expect(code).not.toMatch(/SetValue|CreateSubKey|DeleteSubKey|LocalMachine/);
  });
  it("starts only the checked installer and the installed app, and never switches off certificate checks", () => {
    expect(code.match(/new ProcessStartInfo\(([^,)]+)/g)).toEqual(["new ProcessStartInfo(path", "new ProcessStartInfo(app"]);
    expect(code).not.toMatch(/ServerCertificateValidationCallback|http:\/\//);
  });
  it("never asks for administrator rights", () => {
    expect(src("app.manifest")).toContain('level="asInvoker"');
  });
});

// Windows always has the compiler, so a missing one is an error there. CI runs this on Windows as well.
describe.skipIf(compiler() === null && process.platform !== "win32")("the compiled program", () => {
  let dir: string, p: ChildProcess, server: Server, base: string;
  const waiting: ((v: string) => void)[] = [];
  let handler: (req: IncomingMessage, res: ServerResponse) => void;
  const ask = (...a: string[]): Promise<string> => new Promise((r) => { waiting.push(r); p.stdin!.write(`${a.join(" ")}\n`); });

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "ts-inst-"));
    const exe = join(dir, "check.exe");
    compile(config, exe, { target: "exe", sources: [join(AGENT, "installer/Ed25519.cs"), join(AGENT, "installer/Release.cs"), join(AGENT, "test/fixtures/InstallerCheck.cs")] });
    p = process.platform === "win32" ? spawn(exe) : spawn("mono", [exe]);
    p.stderr!.on("data", (b: Buffer) => console.error(b.toString()));
    createInterface({ input: p.stdout! }).on("line", (l) => waiting.shift()!(JSON.parse(l) as string));
    const key = join(dir, "key.pem"), cert = join(dir, "cert.pem");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", "2", "-subj", "/CN=localhost"], { stdio: "ignore" });
    server = createServer({ key: readFileSync(key), cert: readFileSync(cert) }, (q, s) => handler(q, s));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
    base = `https://localhost:${(server.address() as AddressInfo).port}`;
  }, 60_000);
  afterAll(async () => {
    // Windows keeps the file of a running program; it must be gone before the folder can go.
    const gone = new Promise((r) => p.once("exit", r));
    p.kill();
    await gone;
    server?.closeAllConnections();
    server?.close();
    rmSync(dir, { recursive: true, force: true });
  });

  const b64 = (b: Buffer): string => b.toString("base64");
  it("checks signatures as Node does, also when any bit is changed", async () => {
    for (let i = 0; i < 12; i++) {
      const { publicKey, privateKey } = generateKeyPairSync("ed25519");
      const pub = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
      const msg = randomBytes(i * 17 + 1), sig = sign(null, msg, privateKey);
      expect(await ask("verify", b64(pub), b64(msg), b64(sig))).toBe("yes");
      for (const what of [msg, sig, pub]) {
        const at = i % what.length, old = what[at]!;
        what[at] = old ^ (1 << (i % 8));
        expect(await ask("verify", b64(pub), b64(msg), b64(sig))).toBe("no");
        what[at] = old;
      }
    }
  }, 30_000);
  it("passes the RFC 8032 example and refuses a second form of the same signature", async () => {
    const pub = Buffer.from("3d4017c3e843895a92b70aa74d1b7ebc9c982ccf2ec4968cc0cd55f12af4660c", "hex");
    const sig = Buffer.from("92a009a9f0d4cab8720e820b5f642540a2b27b5416503f8fb3762223ebdb69da085ac1e43e15996e458f3613d0f11d8c387b2eaeb4302aeeb00d291612bb0c00", "hex");
    const msg = Buffer.from([0x72]);
    expect(await ask("verify", b64(pub), b64(msg), b64(sig))).toBe("yes");
    // s + L: the same point, but not the one allowed encoding.
    const order = (1n << 252n) + 27742317777372353535851937790883648493n;
    let s = BigInt(`0x${Buffer.from(sig.subarray(32)).reverse().toString("hex")}`) + order;
    const forged = Buffer.from(sig);
    for (let i = 32; i < 64; i++, s >>= 8n) forged[i] = Number(s & 255n);
    expect(await ask("verify", b64(pub), b64(msg), b64(forged))).toBe("no");
  });

  const app = Buffer.from("the app");
  const item = (over: object = {}): object => ({ ...(describePackage(app, { component: "runtime", version: "0.1.5", platform: "win-x64", privateKeyPem: keys.privateKeyPem }) as object), keyId: "k1", url: "https://x.test/r", ...over });
  const choose = (plan: unknown, root: object = {}): Promise<string> => ask("choose", b64(Buffer.from(JSON.stringify({ ok: true, plan, heldBack: [], ...root }))));
  it("takes the signed app from the answer, and nothing else", async () => {
    expect(await choose([{ component: "web", version: "9.9.9" }, item()])).toBe("0.1.5");
    expect(await choose([])).toMatch(/no version to install yet/);
    for (const bad of [{ version: "0.1.4" }, { sha256: "0".repeat(64) }, { size: 8 }, { keyId: "other" }, { signature: "" }, { signature: "%%" }]) expect(await choose([item(bad)]), JSON.stringify(bad)).toMatch(/not signed by TallySync/);
    for (const bad of [{ version: "../../x" }, { version: "1.2.3\n" }, { size: -1 }, { size: "7" }, { sha256: "xyz" }]) expect(await choose([item(bad)]), JSON.stringify(bad)).toMatch(/not valid/);
    expect(await choose([item()], { ok: false })).toMatch(/not valid/);
    expect(await ask("choose", b64(Buffer.from("<html>")))).toMatch(/not valid/);
  });

  it("asks with the channel and platform only", async () => {
    let body = "";
    handler = (q, s) => { q.on("data", (c: Buffer) => { body += c.toString(); }); q.on("end", () => s.end("{}")); };
    expect(await ask("ask", `${base}/check`)).toBe("{}");
    expect(JSON.parse(body)).toEqual({ installed: {}, channel: "stable", platform: "win-x64" });
    handler = (_q, s) => s.writeHead(500).end();
    expect(await ask("ask", `${base}/check`)).toMatch(/internet connection/);
    expect(await ask("ask", "https://localhost:1/check")).toMatch(/internet connection/);
    expect(await ask("ask", "http://localhost:1/check")).toMatch(/not secure/);
    // Windows tries a closed port several times before it gives up.
  }, 30_000);

  const big = randomBytes(700_000);
  const sha = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
  it("goes on where a broken download stopped, and follows GitHub's redirect", async () => {
    const ranges: (string | undefined)[] = [];
    handler = (q, s) => {
      if (q.url === "/r") return void s.writeHead(302, { Location: "/real" }).end();
      ranges.push(q.headers.range);
      const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? "")?.[1] ?? 0);
      s.writeHead(from > 0 ? 206 : 200, { "Content-Length": big.length - from, ...(from > 0 ? { "Content-Range": `bytes ${from}-${big.length - 1}/${big.length}` } : {}) });
      if (ranges.length === 1) return void s.write(big.subarray(0, 300_000), () => setTimeout(() => s.destroy(), 100));
      s.end(big.subarray(from));
    };
    expect(await ask("download", `${base}/r`, sha(big), String(big.length))).toBe("saved 700000");
    expect(ranges).toHaveLength(2);
    expect(ranges[1]).toMatch(/^bytes=[1-9]/);
  }, 20_000);
  it("downloads in parts at the same time when the server sends ranges, and a broken part goes on alone", async () => {
    const ranges: string[] = [];
    let open = 0, most = 0, broke = false;
    handler = (q, s) => {
      if (q.url === "/r") return void s.writeHead(302, { Location: "/real" }).end();
      const m = /^bytes=(\d+)-(\d+)$/.exec(q.headers.range ?? "");
      if (!m) return void s.end(big);
      ranges.push(m[0]);
      const from = Number(m[1]), to = Number(m[2]);
      open++;
      most = Math.max(most, open);
      s.on("close", () => open--);
      s.writeHead(206, { "Content-Length": to - from + 1, "Content-Range": `bytes ${from}-${to}/${big.length}` });
      s.flushHeaders();
      if (from > 0 && !broke) {
        broke = true;
        return void s.write(big.subarray(from, from + 50_000), () => setTimeout(() => s.destroy(), 100));
      }
      // Held open a little, so the parts overlap.
      setTimeout(() => s.end(big.subarray(from, to + 1)), 300);
    };
    expect(await ask("download", `${base}/r`, sha(big), String(big.length))).toBe("saved 700000");
    // 700 000 bytes make two parts of 350 000.
    expect(most).toBe(2);
    expect(ranges).toEqual(["bytes=0-349999", "bytes=350000-699999", "bytes=400000-699999"]);
  }, 20_000);
  it("refuses a range answer for another place or another file", async () => {
    handler = (q, s) => {
      const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? "")?.[1] ?? 0);
      s.writeHead(206, { "Content-Range": `bytes ${from + 1}-${big.length - 1}/${big.length}` }).end(big.subarray(from + 1));
    };
    expect(await ask("download", `${base}/r`, sha(big), String(big.length))).toMatch(/not the expected file/);
    handler = (q, s) => {
      const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? "")?.[1] ?? 0);
      s.writeHead(206, { "Content-Range": `bytes ${from}-${big.length - 1}/${big.length + 1}` }).end(big.subarray(from));
    };
    expect(await ask("download", `${base}/r`, sha(big), String(big.length))).toMatch(/not the expected file/);
  }, 20_000);
  it("refuses a changed, a longer and a missing file, and stops when asked", async () => {
    handler = (_q, s) => s.end(big);
    expect(await ask("download", `${base}/r`, sha(app), String(big.length))).toMatch(/damaged or not the expected/);
    expect(await ask("download", `${base}/r`, sha(big), "1000")).toMatch(/not the expected file/);
    expect(await ask("download", `${base}/r`, sha(big), String(big.length), "1000")).toBe("cancelled");
    handler = (_q, s) => s.writeHead(404).end();
    expect(await ask("download", `${base}/r`, sha(big), "5")).toMatch(/not available right now/);
  }, 20_000);
  it("the whole program compiles and is small", () => {
    const exe = join(dir, "TallySyncSetup.exe");
    compile(config, exe);
    expect(existsSync(exe)).toBe(true);
    expect(readFileSync(exe).length).toBeLessThan(200_000);
  }, 30_000);
});

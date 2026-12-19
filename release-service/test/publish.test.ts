import { mkdirSync, mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { applyPlan, ComponentStore } from "../../agent/src/main/components/install";
import { describePackage, newKeyPair, packDir, parsePairs, signedText } from "../scripts/publish-lib.mjs";
import { signedText as agentSignedText } from "../../agent/src/main/components/install";

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "ts-pub-")); mkdirSync(join(dir, "src", "sub"), { recursive: true }); writeFileSync(join(dir, "src", "a.txt"), "hello"); writeFileSync(join(dir, "src", "sub", "b.txt"), "x".repeat(1000)); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("publish helpers", () => {
  it("signs the same text the agent verifies", () => {
    const i = { component: "web", version: "1.0.0", sha256: "a".repeat(64), size: 5 };
    expect(signedText(i, "win-x64")).toBe(agentSignedText(i, "win-x64"));
  });
  it("packs deterministically", () => {
    expect(packDir(join(dir, "src")).bytes.equals(packDir(join(dir, "src")).bytes)).toBe(true);
  });
  it("a published package installs through the agent's own apply code", async () => {
    const k = newKeyPair();
    const { bytes } = packDir(join(dir, "src"));
    const d = describePackage(bytes, { component: "web", version: "1.0.0", platform: "win-x64", privateKeyPem: k.privateKeyPem });
    const store = new ComponentStore(join(dir, "components"));
    const done = await applyPlan([{ ...d, component: "web", url: "https://h.example/p.tgz", keyId: "k1", provides: {}, requires: {}, notes: "" }], {
      store, platform: "win-x64", keys: [{ id: "k1", key: k.publicKeyBase64 }], timeoutMs: 5000, keepVersions: 2, limits: { maxBytes: 1e6, maxFiles: 50 }, work: join(dir, "work"),
      doFetch: async () => new Response(new Uint8Array(bytes)),
    });
    expect(done).toHaveLength(1);
    expect(readFileSync(join(store.dir("web", "1.0.0"), "sub", "b.txt"), "utf8")).toBe("x".repeat(1000));
  });
  it("parses capability pairs", () => {
    expect(parsePairs(["agent_api=>=3"], false)).toEqual({ agent_api: ">=3" });
    expect(parsePairs(["agent_api=3"], true)).toEqual({ agent_api: 3 });
    expect(() => parsePairs(["agent_api=3"], false)).toThrow();
    expect(() => parsePairs(["Bad=3"], true)).toThrow();
    expect(() => parsePairs(["x"], true)).toThrow();
  });
});

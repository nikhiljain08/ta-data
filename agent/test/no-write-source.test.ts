import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const EXT = /\.(ts|tsx|js|mjs|cjs|mts|cts)$/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : EXT.test(p) ? [p] : [];
  });
}

const files = walk(SRC).map((p) => ({ rel: relative(SRC, p).split(sep).join("/"), text: readFileSync(p, "utf8") }));
const ALLOWED = ["tally/guard.ts", "tally/requests.ts"];
/** The Excel import is the one place that writes to Tally (Rule 0 exception, D81, D83). Everything else is checked. */
const IMPORT = "import/";
/** The only files that may use it: the composition root and the signed-in website. */
const IMPORT_USERS = ["main/index.ts", "main/web/server.ts"];
const readOnly = files.filter((f) => !f.rel.startsWith(IMPORT));
const others = readOnly.filter((f) => f.rel !== "tally/guard.ts");
const hits = (re: RegExp, set = others) => set.filter((f) => re.test(f.text)).map((f) => f.rel);

describe("only the Excel import can write", () => {
  it("no other code uses it, so sync cannot reach a write", () => {
    const users = hits(/from\s*["'](?:\.\.?\/)+import\/|import\s*\(\s*["'][^"']*import\//, readOnly);
    expect(users).toEqual(IMPORT_USERS);
  });
  it("it has its own send code and does not touch the read client or its guard", () => {
    expect(hits(/["'](?:\.\.\/)+tally\/(client|guard)["']/, files.filter((f) => f.rel.startsWith(IMPORT)))).toEqual([]);
  });
  it("it talks to this computer only", () => {
    const client = files.find((f) => f.rel === "import/client.ts")!.text;
    expect(client).toContain("127.0.0.1");
    expect(client).not.toMatch(/https?:\/\/(?!127\.0\.0\.1)|0\.0\.0\.0/);
  });
});

describe("source never builds write requests", () => {
  it("finds source files", () => expect(files.length).toBeGreaterThan(0));
  it("request tag literal only in guard.ts and requests.ts", () => {
    const bad = readOnly.filter((f) => /TALLYREQUEST/i.test(f.text) && !ALLOWED.includes(f.rel)).map((f) => f.rel);
    expect(bad).toEqual([]);
  });
  it("no write verb closing the request tag anywhere (guard included)", () => {
    expect(hits(new RegExp("Import[^<]{0,20}</\\s*TALLYREQUEST", "i"), readOnly)).toEqual([]);
  });
  it("no Import word near the request tag", () => {
    expect(hits(/TALLYREQUEST[\s\S]{0,120}\bImport\b|\bImport\b[\s\S]{0,120}TALLYREQUEST/i)).toEqual([]);
  });
  it.each(["IMPORTDATA", "REQUESTDATA", "TALLYMESSAGE", "<FUNCTION", "Execute"])("deny token %s", (t) => {
    expect(hits(new RegExp(t.replace(/[<=]/g, "\\$&")))).toEqual([]);
  });
  it("no ACTION attribute assignment", () => {
    expect(hits(/ACTION\s*=/)).toEqual([]);
  });
  it("no join/fromCharCode near quoted TALLY/REQUEST fragments (heuristic, 200 chars; cannot catch every obfuscation)", () => {
    const frag = "[\"'`]\\s*(?:TALLY|REQUEST)\\s*[\"'`]";
    const re = new RegExp(`${frag}[\\s\\S]{0,200}(?:\\.join\\(|fromCharCode)|(?:\\.join\\(|fromCharCode)[\\s\\S]{0,200}${frag}`);
    expect(hits(re)).toEqual([]);
  });
  it("no string-concatenation tricks to build the tag name", () => {
    expect(hits(/["'`]TALLY["'`]\s*\+|\+\s*["'`]REQUEST["'`]|TALLY\$\{|["'`]TALLY["'`]\s*,\s*["'`]REQUEST["'`]/)).toEqual([]);
  });
});

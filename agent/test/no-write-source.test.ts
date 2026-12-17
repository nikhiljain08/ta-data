import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "src");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

const files = walk(SRC).map((p) => ({ rel: relative(SRC, p).split(sep).join("/"), text: readFileSync(p, "utf8") }));
const ALLOWED = ["tally/guard.ts", "tally/requests.ts"];
const writeVerbClose = new RegExp("Import\\s*</" + "TALLYREQUEST", "i");

describe("source never builds write requests", () => {
  it("finds source files", () => {
    expect(files.length).toBeGreaterThan(0);
  });
  it("TALLYREQUEST appears only in guard.ts and requests.ts", () => {
    const bad = files.filter((f) => /TALLYREQUEST/i.test(f.text) && !ALLOWED.includes(f.rel)).map((f) => f.rel);
    expect(bad).toEqual([]);
  });
  it("no Import closing TALLYREQUEST anywhere in src", () => {
    const bad = files.filter((f) => writeVerbClose.test(f.text)).map((f) => f.rel);
    expect(bad).toEqual([]);
  });
});

import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "src", "main", "query");
const files = readdirSync(DIR).filter((f) => f.endsWith(".ts")).map((f) => ({ f, text: readFileSync(join(DIR, f), "utf8") }));
const hits = (re: RegExp) => files.filter((x) => re.test(x.text)).map((x) => x.f);

describe("the query layer source has no write path", () => {
  it("finds its files", () => expect(files.length).toBeGreaterThanOrEqual(8));
  it("no SQL write or schema verb anywhere", () => {
    expect(hits(/\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|REPLACE|VACUUM|ATTACH|DETACH|REINDEX|TRUNCATE)\b/)).toEqual([]);
  });
  it("no exec, no transaction, no user-defined SQL entry point", () => {
    expect(hits(/\.exec\s*\(|\.transaction\s*\(|\.loadExtension\s*\(|\.backup\s*\(|\.serialize\s*\(/)).toEqual([]);
  });
  it("the only pragmas are the read-only lock and the unlock key", () => {
    const pragmas = files.flatMap((x) => [...x.text.matchAll(/pragma\(\s*([^)]*)\)/g)].map((m) => `${x.f}: ${m[1]}`));
    expect(pragmas.sort()).toEqual(['db.ts: "busy_timeout = 5000"', 'db.ts: "cache_size = -65536"', 'db.ts: "query_only = ON"', 'db.ts: "user_version", { simple: true }', "db.ts: pragma"]);
  });
  it("opens the database read-only and never imports the writer", () => {
    expect(readFileSync(join(DIR, "db.ts"), "utf8")).toMatch(/readonly: true, fileMustExist: true/);
    expect(hits(/store\/local-store/)).toEqual([]);
  });
  it("no server: nothing listens or imports a network module", () => {
    expect(hits(/\.listen\s*\(|from ["'](?:node:)?(?:http|https|net|http2|dgram)["']/)).toEqual([]);
  });
});

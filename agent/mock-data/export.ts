/** Saves the generated mock books: small JSON in mock-data/data/lite, gzip of the 50,000-record set in mock-data/data/full. Run: npm run mock:data */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { DATA_DIR, FULL_MULT, generateMockData } from "./index";

rmSync(DATA_DIR, { recursive: true, force: true });
const now = new Date();
for (const [size, opts] of [["lite", {}], ["full", { contractorMult: FULL_MULT }]] as const) {
  const dir = join(DATA_DIR, size);
  mkdirSync(dir, { recursive: true });
  for (const f of generateMockData(now, opts)) {
    const text = JSON.stringify(f) + "\n";
    if (size === "lite") writeFileSync(join(dir, `${f.company.guid}.json`), JSON.stringify(f, null, 1) + "\n");
    else writeFileSync(join(dir, `${f.company.guid}.json.gz`), gzipSync(text, { level: 9 }));
    console.log(`${size}: ${f.company.name}: ${f.batches.length} batches`);
  }
}

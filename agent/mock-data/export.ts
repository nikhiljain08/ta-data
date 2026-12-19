/** Saves the generated mock books as JSON, one file per company, in mock-data/data. Run: npm run mock:data */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DATA_DIR, generateMockData } from "./index";

rmSync(DATA_DIR, { recursive: true, force: true });
mkdirSync(DATA_DIR, { recursive: true });
for (const f of generateMockData(new Date())) {
  writeFileSync(join(DATA_DIR, `${f.company.guid}.json`), JSON.stringify(f, null, 1) + "\n");
  console.log(`${f.company.name}: ${f.batches.length} batches`);
}

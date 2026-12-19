// Plan 0 trial runner. Not shipped. Export-only, through the real client + guard + parsers.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { TallyClient } from "../../src/tally/client";
import { ENTITY_SPECS, type EntityName } from "../../src/tally/entities";
import { parseEntity, type EntityRecord, type SkipInfo } from "../../src/tally/parse";
import { buildCollectionRequest } from "../../src/tally/requests";
import { assertExportOnly } from "../../src/tally/guard";

const company = process.argv[2] ?? "Abc Company";
const outDir = process.argv[3] ?? "plan0-out";
const from = process.argv[4] ?? "20260401";
const to = process.argv[5] ?? "20270331";
mkdirSync(outDir, { recursive: true });
const client = new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: Number(process.env["P0_TIMEOUT"] ?? 20000) });
const only = process.env["P0_ENTITIES"]?.split(",").filter(Boolean);
const names = (Object.keys(ENTITY_SPECS) as EntityName[]).filter((n) => only === undefined || only.includes(n));

async function* one(b: Uint8Array): AsyncGenerator<Uint8Array> { yield b; }

for (const entity of names) {
  console.log(`\n=== ${entity} ===`);
  const req = buildCollectionRequest(entity, entity === "companies" ? {} : { company, fromDate: from, toDate: to });
  try { assertExportOnly(req); console.log("guard: ok"); } catch (e) { console.log("guard: BLOCKED", (e as Error).message); continue; }
  writeFileSync(join(outDir, `${entity}.request.xml`), req);
  let text: string;
  try { text = await client.send(req); } catch (e) { console.log("request error:", (e as Error).name, (e as Error).message); console.log("STOPPING at first request error"); break; }
  writeFileSync(join(outDir, `${entity}.response.xml`), text);
  console.log("response bytes:", text.length);
  const skips: SkipInfo[] = [];
  const recs: EntityRecord[] = [];
  try {
    for await (const r of parseEntity(entity, one(Buffer.from(text, "utf8")), { onSkip: (s) => skips.push(s) })) recs.push(r);
  } catch (e) { console.log("parse error:", (e as Error).name, (e as Error).message); }
  console.log("records:", recs.length, "skips:", skips.length);
  for (const s of skips.slice(0, 5)) console.log("  skip", JSON.stringify(s));
  // fields that are null in every record (unknown/missing)
  if (recs.length) {
    const keys = Object.keys(recs[0]!);
    const allNull = keys.filter((k) => recs.every((r) => r[k] === null || (Array.isArray(r[k]) && (r[k] as unknown[]).length === 0)));
    console.log("null/empty in ALL records:", allNull.join(", ") || "(none)");
  }
  for (const r of recs.slice(0, entity === "vouchers" ? 6 : 2)) console.log(JSON.stringify(r));
  // tags present in the response but not in spec paths (unknown fields)
  const tags = new Set([...text.matchAll(/<([A-Z][A-Z0-9.]*)[ >]/g)].map((m) => m[1]!));
  console.log("tags in response:", [...tags].join(" "));
}

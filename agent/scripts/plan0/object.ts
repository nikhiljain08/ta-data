// Plan 0: export ONE master object by name through the real client + guard. Not shipped. Read-only.
import { writeFileSync } from "node:fs";
import { TallyClient } from "../../src/tally/client";
import { buildObjectRequest } from "../../src/tally/requests";

const [type = "Ledger", name = "Test Customer A", company = "Abc Company", out = "object.response.xml"] = process.argv.slice(2);
const client = new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: 15000 });
const req = buildObjectRequest(type, name, company);
console.log(req);
try {
  const text = await client.send(req);
  writeFileSync(out, text);
  console.log("bytes:", text.length);
} catch (e) {
  console.log("FAILED:", (e as Error).name, (e as Error).message);
}

// Plan 0: export ONE Tally report through the real client + guard. Not shipped. Read-only.
import { writeFileSync } from "node:fs";
import { TallyClient } from "../../src/tally/client";
import { buildReportRequest } from "../../src/tally/requests";

const [report = "Trial Balance", company = "Abc Company", out = "report.response.xml", from = "20260401", to = "20270331", explode = "", group = ""] = process.argv.slice(2);
const client = new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: 15000 });
const req = buildReportRequest(report, company, from, to, explode === "explode", group === "" ? undefined : group);
console.log(req);
try {
  const text = await client.send(req);
  writeFileSync(out, text);
  console.log("bytes:", text.length);
} catch (e) {
  console.log("FAILED:", (e as Error).name, (e as Error).message);
}

// Plan 0: run the agent's own ledgers window (with balances) against live Tally. Not shipped. Nothing is stored.
import { DEFAULTS } from "../../src/config/defaults";
import { realClock } from "../../src/sched/clock";
import { Governor } from "../../src/sched/governor";
import { Runner, type Batch } from "../../src/sync/runner";
import { SyncStore } from "../../src/sync/store";
import { TallyClient } from "../../src/tally/client";

const company = process.argv[2] ?? "Abc Company";
const booksFrom = process.argv[3] ?? "20260401";
const asOf = process.argv[4] ?? new Date().toISOString().slice(0, 10).replaceAll("-", "");
const batches: Batch[] = [];
const runner = new Runner({
  tally: new TallyClient({ host: "127.0.0.1", port: 9000, timeoutMs: 20000 }),
  governor: new Governor(DEFAULTS, realClock),
  store: new SyncStore(":memory:"),
  sink: async (b) => void batches.push(b),
  cfg: DEFAULTS,
  guidOf: () => "g",
});
const keep = setInterval(() => {}, 1000);
try {
  await runner.runWindow({ company, entity: "ledgers", booksFrom, asOf }, "steady");
  for (const r of batches.flatMap((b) => b.records)) console.log(JSON.stringify({ name: r["name"], parent: r["parent"], opening: r["opening_balance"], closing: r["closing_balance"] }));
} catch (e) {
  console.log("FAILED:", (e as Error).name, (e as Error).message);
}
clearInterval(keep);
process.exit(0);

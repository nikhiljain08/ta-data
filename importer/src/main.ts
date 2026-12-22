import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { openRunLog } from "./runlog";
import { startServer } from "./server";
import { tallyClient } from "./tally";

const dist = fileURLToPath(new URL(".", import.meta.url));
startServer({ tally: tallyClient(), log: openRunLog(join(dist, "..", "data", "run.jsonl")), port: 47660, page: join(dist, "ui", "index.html") }).then(
  ({ url }) => console.log(`Excel to Tally is running. Open ${url}`),
  (e: Error) => {
    console.error(`Could not start: ${e.message}`);
    process.exitCode = 1;
  },
);

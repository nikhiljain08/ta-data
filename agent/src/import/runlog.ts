import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname } from "node:path";
import type { Outcome } from "./types";

export interface RunLog {
  done(): Set<string>;
  unknown(): Set<string>;
  write(key: string, outcome: "sending" | Outcome): void;
  resolve(key: string, inTally: boolean): void;
}

/** Append-only JSON lines. The last word on a key wins; a key once created stays done until resolved "not in Tally". */
export function openRunLog(path: string): RunLog {
  mkdirSync(dirname(path), { recursive: true });
  const done = new Set<string>();
  const unknown = new Set<string>();
  const apply = (key: string, outcome: string) => {
    if (outcome === "sending" || outcome === "unknown") return void unknown.add(key);
    unknown.delete(key);
    if (outcome === "created") done.add(key);
    if (outcome === "absent") done.delete(key);
  };
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  for (const line of text.split("\n")) {
    try {
      const e = JSON.parse(line) as { key: string; outcome: string };
      apply(e.key, e.outcome);
    } catch {
      // Empty, or half written by a crash before its request was sent.
    }
  }
  if (text && !text.endsWith("\n")) appendFileSync(path, "\n");
  const add = (key: string, outcome: string) => {
    appendFileSync(path, JSON.stringify({ at: new Date().toISOString(), key, outcome }) + "\n", { flush: true });
    apply(key, outcome);
  };
  return {
    done: () => new Set(done),
    unknown: () => new Set(unknown),
    write: add,
    resolve: (key, inTally) => add(key, inTally ? "created" : "absent"),
  };
}

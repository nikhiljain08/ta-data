import type { RunLog } from "./runlog";
import { TallyOff } from "./client";
import type { Item, Ledger, Plan, Result, Tally, Voucher } from "./types";
import { norm } from "./values";
import { ledgerXml, parseReply, voucherXml } from "./xml";

export interface SendDeps { tally: Tally; log: RunLog; company: string; items: Item[]; shouldStop(): boolean; onResult(r: Result): void }

export async function send(d: SendDeps): Promise<Result[]> {
  const results: Result[] = [];
  const report = (r: Result) => (results.push(r), d.onResult(r));
  const failedLedgers = new Set<string>();
  let halt = "";
  const order = [...d.items].sort((a, b) => Number(a.kind === "voucher") - Number(b.kind === "voucher"));
  for (const item of order) {
    if (item.status === "skip") { report({ item, outcome: "skipped", ...(item.reason && { reason: item.reason }) }); continue; }
    if (!halt && d.shouldStop()) halt = "Stopped by you";
    if (halt) { report({ item, outcome: "not-sent", reason: halt }); continue; }
    const missing = item.kind === "voucher" ? (item.record as Voucher).lines.find((l) => failedLedgers.has(norm(l.ledger))) : undefined;
    if (missing) { report({ item, outcome: "not-sent", reason: `Ledger "${missing.ledger}" was not created` }); continue; }
    const xml = item.kind === "ledger" ? ledgerXml(d.company, item.record as Ledger) : voucherXml(d.company, item.record as Voucher);
    d.log.write(item.key, "sending");
    let result: Result;
    try {
      const reply = parseReply(await d.tally.post(xml));
      if (reply.ok) result = { item, outcome: "created" };
      else if (reply.sure) result = { item, outcome: "failed", reason: reply.reason };
      else {
        halt = "Stopped: an entry before this one is unknown";
        result = { item, outcome: "unknown", reason: reply.reason };
      }
    } catch (e) {
      if (e instanceof TallyOff) {
        halt = "Tally is not open";
        result = { item, outcome: "not-sent", reason: halt };
      } else {
        halt = "Stopped: an entry before this one is unknown";
        result = { item, outcome: "unknown", reason: "No reply. Check in Tally." };
      }
    }
    d.log.write(item.key, result.outcome);
    if (result.outcome === "failed" && item.kind === "ledger") failedLedgers.add(norm((item.record as Ledger).name));
    report(result);
  }
  return results;
}

export const samePlan = (a: Plan, b: Plan): boolean => {
  const shape = (p: Plan) => JSON.stringify([p.errors.length, p.items.map((i) => [i.key, i.status])]);
  return shape(a) === shape(b);
};

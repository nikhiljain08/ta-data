export const dynamic = "force-dynamic";
import type { NextRequest } from "next/server";
import { isoDate, normalizeVoucherType, num, str } from "@/lib/local/adapt";
import { guard, json, listAll, scopeOf } from "@/lib/local/serve";

export const GET = guard(async (req: NextRequest) => {
  const { scope } = await scopeOf(req);
  if (scope === null) return json([]);
  const rows = (await listAll("vouchers", scope, { cap: 1000 })).filter((v) => v.is_cancelled !== true);
  // The ledger lines of a voucher are fetched when it is opened (/api/data/voucher/<id>).
  return json(rows.map((v) => ({
    id: str(v.id), number: str(v.voucher_number) || str(v.id), party: str(v.party_ledger), narration: str(v.narration),
    type: normalizeVoucherType(v.voucher_type), amount: num(v.amount), date: isoDate(v.date), gst: "GST", entries: [],
  })));
});

import type { Sql } from "./db";
import { formatScaled, money, parseScaledText } from "./money";
import { LEDGER_BALANCE } from "./lists";
import type { Detail, DetailRequest, Row } from "./types";

/** Child lists are capped like the old dashboard (500); recent-voucher lists are short on purpose. */
const CHILD_LIMIT = 500;
const RECENT_LIMIT = 20;

const scope = (r: DetailRequest): Record<string, unknown> => ({ id: r.id, cid: r.company === "all" ? null : r.company });
const WHERE = "x.id = @id AND (@cid IS NULL OR x.company_id = @cid)";
const COMMON = "x.id AS id, x.company_id AS company_id, c.name AS company_name, c.currency AS currency";
const FROM = (t: string) => `${t} x JOIN companies c ON c.id = x.company_id`;

function fix(row: Record<string, unknown>, moneyCols: readonly string[], boolCols: readonly string[] = []): Row {
  const out = { ...row } as Row;
  for (const k of moneyCols) out[k] = money(row[k]);
  for (const k of boolCols) out[k] = row[k] === 1;
  return out;
}
const fixAll = (rows: Record<string, unknown>[], moneyCols: readonly string[], boolCols: readonly string[] = []): Row[] => rows.map((r) => fix(r, moneyCols, boolCols));

export function detail(sql: Sql, req: DetailRequest): Detail | null {
  switch (req.kind) {
    case "voucher":
      return voucher(sql, req);
    case "ledger":
      return ledger(sql, req);
    case "stock-item":
      return stockItem(sql, req);
    case "purchase-order":
      return purchaseOrder(sql, req);
  }
}

function voucher(sql: Sql, req: DetailRequest): Detail | null {
  const p = scope(req);
  const head = sql.get<Record<string, unknown>>(
    `SELECT ${COMMON}, x.voucher_number AS voucher_number, x.voucher_type AS voucher_type, x.date AS date, x.party_ledger AS party_ledger, x.narration AS narration,
            x.is_invoice AS is_invoice, x.is_cancelled AS is_cancelled, x.is_optional AS is_optional, x.guid AS guid, x.alter_id AS alter_id, x.synced_at AS synced_at
       FROM ${FROM("vouchers")} WHERE ${WHERE}`,
    p,
  );
  if (head === undefined) return null;
  const v = { v: req.id };
  const ledgerEntries = sql.all<Record<string, unknown>>(
    `SELECT id, ledger_name, is_deemed_positive, CAST(amount AS TEXT) AS amount FROM voucher_ledger_entries WHERE voucher_id = @v ORDER BY id LIMIT ${CHILD_LIMIT}`, v);
  const inventoryEntries = sql.all<Record<string, unknown>>(
    `SELECT id, stock_item_name, is_deemed_positive, CAST(quantity AS TEXT) AS quantity, CAST(rate AS TEXT) AS rate, CAST(amount AS TEXT) AS amount, godown_name
       FROM voucher_inventory_entries WHERE voucher_id = @v ORDER BY id LIMIT ${CHILD_LIMIT}`, v);
  const gst = sql.all<Record<string, unknown>>(
    `SELECT id, hsn_code, gst_type, CAST(taxable_value AS TEXT) AS taxable_value, CAST(igst_amount AS TEXT) AS igst_amount, CAST(cgst_amount AS TEXT) AS cgst_amount, CAST(sgst_amount AS TEXT) AS sgst_amount
       FROM gst_details WHERE voucher_id = @v ORDER BY id LIMIT ${CHILD_LIMIT}`, v);
  // Debit and credit by absolute amount and side, over every leg (not just the 500 shown). Tally signs amounts by side.
  const sums = sql.get<{ debit: string; credit: string }>(
    `SELECT CAST(coalesce(SUM(CASE WHEN is_deemed_positive = 1 THEN abs(amount) END), 0) AS TEXT) AS debit,
            CAST(coalesce(SUM(CASE WHEN is_deemed_positive = 0 THEN abs(amount) END), 0) AS TEXT) AS credit
       FROM voucher_ledger_entries WHERE voucher_id = @v`, v) ?? { debit: "0", credit: "0" };
  const debit = parseScaledText(sums.debit);
  const credit = parseScaledText(sums.credit);
  return {
    kind: "voucher",
    row: fix(head, [], ["is_invoice", "is_cancelled", "is_optional"]),
    lists: {
      ledgerEntries: fixAll(ledgerEntries, ["amount"], ["is_deemed_positive"]),
      inventoryEntries: fixAll(inventoryEntries, ["quantity", "rate", "amount"], ["is_deemed_positive"]),
      gst: fixAll(gst, ["taxable_value", "igst_amount", "cgst_amount", "sgst_amount"]),
    },
    balance: { debit: formatScaled(debit), credit: formatScaled(credit), difference: formatScaled(debit - credit), balanced: debit === credit },
  };
}

const RECENT_VOUCHER = (child: string, key: string, extra: string): string => `
  SELECT v.id AS id, v.voucher_number AS voucher_number, v.voucher_type AS voucher_type, v.date AS date, v.party_ledger AS party_ledger,
         v.is_cancelled AS is_cancelled, v.is_optional AS is_optional, ${extra}
    FROM ${child} e JOIN vouchers v ON v.id = e.voucher_id
   WHERE e.company_id = @co AND e.${key} = @name
   ORDER BY v.date DESC, v.id DESC, e.id DESC LIMIT ${RECENT_LIMIT}`;

function ledger(sql: Sql, req: DetailRequest): Detail | null {
  const head = sql.get<Record<string, unknown>>(
    `SELECT ${COMMON}, x.name AS name, x.parent AS parent, CAST(x.opening_balance AS TEXT) AS opening_balance, CAST(x.closing_balance AS TEXT) AS closing_balance,
            CAST(${LEDGER_BALANCE} AS TEXT) AS balance, x.gst_registration_type AS gst_registration_type, x.gstin AS gstin, x.pan AS pan, x.mobile AS mobile,
            x.email AS email, x.country AS country, x.state AS state, x.pincode AS pincode, x.address AS address, x.guid AS guid, x.alter_id AS alter_id, x.synced_at AS synced_at
       FROM ${FROM("ledgers")} WHERE ${WHERE}`,
    scope(req),
  );
  if (head === undefined) return null;
  const key = { co: head["company_id"], name: head["name"] };
  const recent = sql.all<Record<string, unknown>>(RECENT_VOUCHER("voucher_ledger_entries", "ledger_name", "CAST(e.amount AS TEXT) AS amount, e.is_deemed_positive AS is_deemed_positive"), key);
  const count = sql.get<{ n: number }>("SELECT count(DISTINCT voucher_id) AS n FROM voucher_ledger_entries WHERE company_id = @co AND ledger_name = @name", key);
  const row = fix(head, ["opening_balance", "closing_balance", "balance"]);
  row["address"] = parseAddress(head["address"]);
  return { kind: "ledger", row, lists: { recentVouchers: fixAll(recent, ["amount"], ["is_cancelled", "is_optional", "is_deemed_positive"]) }, voucherCount: count?.n ?? 0 };
}

function parseAddress(v: unknown): string[] {
  try {
    const a: unknown = JSON.parse(typeof v === "string" ? v : "[]");
    return Array.isArray(a) ? a.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function stockItem(sql: Sql, req: DetailRequest): Detail | null {
  const head = sql.get<Record<string, unknown>>(
    `SELECT ${COMMON}, x.name AS name, x.parent AS parent, x.category AS category, x.base_units AS base_units, x.gst_applicable AS gst_applicable,
            x.gst_type_of_supply AS gst_type_of_supply, x.hsn_code AS hsn_code, x.description AS description,
            CAST(x.opening_balance AS TEXT) AS opening_balance, CAST(x.opening_rate AS TEXT) AS opening_rate, CAST(x.opening_value AS TEXT) AS opening_value,
            CAST(x.closing_balance AS TEXT) AS closing_balance, CAST(x.closing_rate AS TEXT) AS closing_rate, CAST(x.closing_value AS TEXT) AS closing_value,
            x.guid AS guid, x.alter_id AS alter_id, x.synced_at AS synced_at, (c.stock_synced_at IS NOT NULL) AS stock_synced
       FROM ${FROM("stock_items")} WHERE ${WHERE}`,
    scope(req),
  );
  if (head === undefined) return null;
  const key = { co: head["company_id"], name: head["name"] };
  const recent = sql.all<Record<string, unknown>>(
    RECENT_VOUCHER("voucher_inventory_entries", "stock_item_name", "CAST(e.quantity AS TEXT) AS quantity, CAST(e.rate AS TEXT) AS rate, CAST(e.amount AS TEXT) AS amount, e.godown_name AS godown_name, e.is_deemed_positive AS is_deemed_positive"), key);
  const count = sql.get<{ n: number }>("SELECT count(DISTINCT voucher_id) AS n FROM voucher_inventory_entries WHERE company_id = @co AND stock_item_name = @name", key);
  return {
    kind: "stock-item",
    row: fix(head, ["opening_balance", "opening_rate", "opening_value", "closing_balance", "closing_rate", "closing_value"], ["stock_synced"]),
    lists: { recentVouchers: fixAll(recent, ["quantity", "rate", "amount"], ["is_cancelled", "is_optional", "is_deemed_positive"]) },
    voucherCount: count?.n ?? 0,
  };
}

function purchaseOrder(sql: Sql, req: DetailRequest): Detail | null {
  const head = sql.get<Record<string, unknown>>(
    `SELECT ${COMMON}, x.voucher_number AS voucher_number, x.date AS date, x.party_ledger AS party_ledger, x.narration AS narration, x.order_due_date AS order_due_date,
            x.is_cancelled AS is_cancelled, x.is_optional AS is_optional, x.guid AS guid, x.alter_id AS alter_id, x.synced_at AS synced_at,
            CAST((SELECT coalesce(SUM(i.amount), 0) FROM purchase_order_items i WHERE i.purchase_order_id = x.id) AS TEXT) AS amount
       FROM ${FROM("purchase_orders")} WHERE ${WHERE}`,
    scope(req),
  );
  if (head === undefined) return null;
  const items = sql.all<Record<string, unknown>>(
    `SELECT id, stock_item_name, CAST(quantity AS TEXT) AS quantity, CAST(billed_qty AS TEXT) AS billed_qty, CAST(quantity - billed_qty AS TEXT) AS pending_qty,
            CAST(rate AS TEXT) AS rate, CAST(amount AS TEXT) AS amount, godown_name
       FROM purchase_order_items WHERE purchase_order_id = @id ORDER BY id LIMIT ${CHILD_LIMIT}`, { id: req.id });
  return {
    kind: "purchase-order",
    row: fix(head, ["amount"], ["is_cancelled", "is_optional"]),
    lists: { items: fixAll(items, ["quantity", "billed_qty", "pending_qty", "rate", "amount"]) },
  };
}

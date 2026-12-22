import type { Migration } from "./migrate";

/**
 * Local store schema. Ported from the v2 cloud migrations 0002/0003 (ta-dashboard/supabase/migrations)
 * minus everything cloud-only: org_id, RLS, grants, agents, pairing, the ingest_batch function.
 * Differences from Postgres, on purpose:
 *  - money (numeric(20,4)) is an INTEGER holding value x 10000, so SUM stays exact. Divide by 10000 to show.
 *  - booleans are INTEGER 0/1; address (text[]) is a JSON array in TEXT; ids are integers, not uuids.
 *  - company_id points at companies.id; companies.guid is the key the agent uses.
 * Never edit an applied migration: add the next number.
 */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    sql: `
CREATE TABLE companies (
  id INTEGER PRIMARY KEY,
  guid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  books_from TEXT NOT NULL DEFAULT '',
  starting_from TEXT NOT NULL DEFAULT '',
  ending_at TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);

CREATE TABLE ledger_groups (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  parent TEXT NOT NULL DEFAULT '',
  is_deemed_positive INTEGER NOT NULL DEFAULT 0,
  is_revenue INTEGER NOT NULL DEFAULT 0,
  affects_stock INTEGER NOT NULL DEFAULT 0,
  UNIQUE (company_id, name)
);

CREATE TABLE ledgers (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  parent TEXT NOT NULL DEFAULT '',
  is_deemed_positive INTEGER NOT NULL DEFAULT 0,
  opening_balance INTEGER NOT NULL DEFAULT 0,
  closing_balance INTEGER NOT NULL DEFAULT 0,
  gst_registration_type TEXT NOT NULL DEFAULT '',
  gstin TEXT NOT NULL DEFAULT '',
  pan TEXT NOT NULL DEFAULT '',
  mobile TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  country TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  pincode TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(address)),
  UNIQUE (company_id, name)
);

CREATE TABLE units (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  gst_unit_name TEXT NOT NULL DEFAULT '',
  formal_name TEXT NOT NULL DEFAULT '',
  is_simple_unit INTEGER NOT NULL DEFAULT 1,
  UNIQUE (company_id, name)
);

CREATE TABLE stock_groups (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  parent TEXT NOT NULL DEFAULT '',
  is_addable INTEGER NOT NULL DEFAULT 0,
  UNIQUE (company_id, name)
);

CREATE TABLE godowns (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  parent TEXT NOT NULL DEFAULT '',
  has_no_stock INTEGER NOT NULL DEFAULT 0,
  UNIQUE (company_id, name)
);

CREATE TABLE voucher_types (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  parent TEXT NOT NULL DEFAULT '',
  numbering_method TEXT NOT NULL DEFAULT '',
  is_active INTEGER NOT NULL DEFAULT 1,
  UNIQUE (company_id, name)
);

CREATE TABLE stock_items (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  name TEXT NOT NULL,
  parent TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT '',
  base_units TEXT NOT NULL DEFAULT '',
  gst_applicable TEXT NOT NULL DEFAULT '',
  gst_type_of_supply TEXT NOT NULL DEFAULT '',
  hsn_code TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  opening_balance INTEGER NOT NULL DEFAULT 0,
  opening_rate INTEGER NOT NULL DEFAULT 0,
  opening_value INTEGER NOT NULL DEFAULT 0,
  closing_balance INTEGER NOT NULL DEFAULT 0,
  closing_rate INTEGER NOT NULL DEFAULT 0,
  closing_value INTEGER NOT NULL DEFAULT 0,
  UNIQUE (company_id, name)
);

CREATE TABLE vouchers (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  voucher_number TEXT NOT NULL,
  voucher_type TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  party_ledger TEXT NOT NULL DEFAULT '',
  narration TEXT NOT NULL DEFAULT '',
  is_invoice INTEGER NOT NULL DEFAULT 0,
  is_cancelled INTEGER NOT NULL DEFAULT 0,
  is_optional INTEGER NOT NULL DEFAULT 0,
  UNIQUE (company_id, voucher_number, voucher_type)
);
CREATE INDEX vouchers_company_idx ON vouchers (company_id);
CREATE INDEX vouchers_company_date_idx ON vouchers (company_id, date);

CREATE TABLE purchase_orders (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  voucher_number TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  party_ledger TEXT NOT NULL DEFAULT '',
  narration TEXT NOT NULL DEFAULT '',
  order_due_date TEXT NOT NULL DEFAULT '',
  is_cancelled INTEGER NOT NULL DEFAULT 0,
  is_optional INTEGER NOT NULL DEFAULT 0,
  UNIQUE (company_id, voucher_number)
);
CREATE INDEX purchase_orders_company_idx ON purchase_orders (company_id);

CREATE TABLE voucher_ledger_entries (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  voucher_id INTEGER NOT NULL REFERENCES vouchers (id) ON DELETE CASCADE,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  ledger_name TEXT NOT NULL,
  is_deemed_positive INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX voucher_ledger_entries_company_idx ON voucher_ledger_entries (company_id);
CREATE INDEX voucher_ledger_entries_voucher_id_idx ON voucher_ledger_entries (voucher_id);

CREATE TABLE voucher_inventory_entries (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  voucher_id INTEGER NOT NULL REFERENCES vouchers (id) ON DELETE CASCADE,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  stock_item_name TEXT NOT NULL,
  is_deemed_positive INTEGER NOT NULL DEFAULT 0,
  quantity INTEGER NOT NULL DEFAULT 0,
  rate INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL DEFAULT 0,
  godown_name TEXT NOT NULL DEFAULT ''
);
CREATE INDEX voucher_inventory_entries_company_idx ON voucher_inventory_entries (company_id);
CREATE INDEX voucher_inventory_entries_voucher_id_idx ON voucher_inventory_entries (voucher_id);

CREATE TABLE gst_details (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  voucher_id INTEGER NOT NULL REFERENCES vouchers (id) ON DELETE CASCADE,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  hsn_code TEXT NOT NULL DEFAULT '',
  taxable_value INTEGER NOT NULL DEFAULT 0,
  igst_amount INTEGER NOT NULL DEFAULT 0,
  cgst_amount INTEGER NOT NULL DEFAULT 0,
  sgst_amount INTEGER NOT NULL DEFAULT 0,
  gst_type TEXT NOT NULL DEFAULT ''
);
CREATE INDEX gst_details_company_idx ON gst_details (company_id);
CREATE INDEX gst_details_voucher_id_idx ON gst_details (voucher_id);

CREATE TABLE purchase_order_items (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  purchase_order_id INTEGER NOT NULL REFERENCES purchase_orders (id) ON DELETE CASCADE,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  stock_item_name TEXT NOT NULL,
  quantity INTEGER NOT NULL DEFAULT 0,
  billed_qty INTEGER NOT NULL DEFAULT 0,
  rate INTEGER NOT NULL DEFAULT 0,
  amount INTEGER NOT NULL DEFAULT 0,
  godown_name TEXT NOT NULL DEFAULT ''
);
CREATE INDEX purchase_order_items_company_idx ON purchase_order_items (company_id);
CREATE INDEX purchase_order_items_purchase_order_id_idx ON purchase_order_items (purchase_order_id);

CREATE TABLE sync_checkpoints (
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  entity TEXT NOT NULL,
  last_alter_id INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (company_id, entity)
);
CREATE TABLE sync_runs (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  entity TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  records INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'error')),
  error TEXT
);
CREATE INDEX sync_runs_company_idx ON sync_runs (company_id, started_at DESC);
`,
  },
  {
    version: 2,
    // Currency is a company setting the agent never learns from Tally (same as the cloud schema, v2 0009).
    // The roll-up groups by it, so two currencies are never added together. sync_runs index: latest run per entity.
    sql: `
ALTER TABLE companies ADD COLUMN currency TEXT NOT NULL DEFAULT 'INR' CHECK (currency GLOB '[A-Z][A-Z][A-Z]');
CREATE INDEX sync_runs_entity_idx ON sync_runs (company_id, entity, id DESC);
`,
  },
  {
    version: 3,
    // The ledger and stock item detail pages look up every voucher line of one name in one company.
    sql: `
CREATE INDEX voucher_ledger_entries_ledger_idx ON voucher_ledger_entries (company_id, ledger_name);
CREATE INDEX voucher_inventory_entries_item_idx ON voucher_inventory_entries (company_id, stock_item_name);
`,
  },
  {
    version: 4,
    // The voucher list totals read the cancelled and optional flags of every matching voucher. Without this covering index
    // that is one random table read per voucher (about 1 s for 100,000 vouchers); with it the totals come from the index alone.
    sql: `
CREATE INDEX vouchers_flags_idx ON vouchers (company_id, is_cancelled, is_optional);
`,
  },
  {
    version: 5,
    // When the agent last read Tally's Stock Summary for the company (null = never). Without it the site cannot tell a
    // real zero stock from a stock that was never filled (D64). Additive and nullable. A company that already has stock
    // figures can only have got them from a Stock Summary, so it counts as read.
    sql: `
ALTER TABLE companies ADD COLUMN stock_synced_at TEXT;
UPDATE companies SET stock_synced_at = (
  SELECT max(s.synced_at) FROM stock_items s WHERE s.company_id = companies.id AND (s.closing_balance <> 0 OR s.closing_value <> 0)
);
`,
  },
  {
    version: 6,
    // Records Tally sent that could not be read (a bad amount, no number). They are missing from every figure, and the checkpoint has moved
    // past them, so without this list the site would say all is well. A row goes away when the same record is read properly later.
    sql: `
CREATE TABLE skipped_records (
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  entity TEXT NOT NULL,
  record_key TEXT NOT NULL,
  first_seen TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (company_id, entity, record_key)
) WITHOUT ROWID;
`,
  },
  {
    version: 7,
    // Tally's stock value at the end of a day, for opening and closing stock in profit and loss (D85). Tally works a past value out again
    // when a voucher is added, changed or moved before that day, so the triggers mark those values stale: they are not shown until read again.
    // An item that changes may have a new opening stock, so only the oldest value (the opening one) is checked again; if that differs,
    // saveStockValue marks all the others.
    sql: `
CREATE TABLE stock_values (
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  date TEXT NOT NULL,
  value INTEGER NOT NULL,
  stale INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  PRIMARY KEY (company_id, date)
) WITHOUT ROWID;
CREATE TRIGGER stock_values_line_added AFTER INSERT ON voucher_inventory_entries BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = NEW.company_id AND stale = 0 AND date >= (SELECT date FROM vouchers WHERE id = NEW.voucher_id);
END;
CREATE TRIGGER stock_values_line_removed AFTER DELETE ON voucher_inventory_entries BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = OLD.company_id AND stale = 0 AND date >= (SELECT date FROM vouchers WHERE id = OLD.voucher_id);
END;
CREATE TRIGGER stock_values_voucher_moved AFTER UPDATE OF date ON vouchers
WHEN OLD.date <> NEW.date AND EXISTS (SELECT 1 FROM voucher_inventory_entries WHERE voucher_id = OLD.id) BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = OLD.company_id AND stale = 0 AND date >= min(OLD.date, NEW.date);
END;
CREATE TRIGGER stock_values_item_added AFTER INSERT ON stock_items BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = NEW.company_id AND stale = 0 AND date = (SELECT min(date) FROM stock_values WHERE company_id = NEW.company_id);
END;
CREATE TRIGGER stock_values_item_changed AFTER UPDATE OF alter_id ON stock_items WHEN OLD.alter_id <> NEW.alter_id BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = NEW.company_id AND stale = 0 AND date = (SELECT min(date) FROM stock_values WHERE company_id = NEW.company_id);
END;
`,
  },
  {
    version: 8,
    rebuild: true,
    // A voucher is known by its GUID, not by its number and type (D86, D87). Numbers start again every April in many books, so the new year's
    // "Sales 1" replaced the old year's; and a voucher whose number or type changed was stored twice. The double rows go here (the highest
    // AlterID is how the voucher is now); the replaced ones are read from Tally again (Controller.readLost). Rows without a GUID keep the old key.
    sql: `
DROP TRIGGER stock_values_line_added;
DROP TRIGGER stock_values_line_removed;
DROP TRIGGER stock_values_voucher_moved;
CREATE INDEX tmp_vouchers_guid ON vouchers (company_id, guid);
CREATE INDEX tmp_orders_guid ON purchase_orders (company_id, guid);
DELETE FROM vouchers WHERE guid <> '' AND EXISTS (SELECT 1 FROM vouchers n WHERE n.company_id = vouchers.company_id AND n.guid = vouchers.guid AND (n.alter_id > vouchers.alter_id OR (n.alter_id = vouchers.alter_id AND n.id > vouchers.id)));
DELETE FROM purchase_orders WHERE guid <> '' AND EXISTS (SELECT 1 FROM purchase_orders n WHERE n.company_id = purchase_orders.company_id AND n.guid = purchase_orders.guid AND (n.alter_id > purchase_orders.alter_id OR (n.alter_id = purchase_orders.alter_id AND n.id > purchase_orders.id)));
DELETE FROM voucher_ledger_entries WHERE voucher_id NOT IN (SELECT id FROM vouchers);
DELETE FROM voucher_inventory_entries WHERE voucher_id NOT IN (SELECT id FROM vouchers);
DELETE FROM gst_details WHERE voucher_id NOT IN (SELECT id FROM vouchers);
DELETE FROM purchase_order_items WHERE purchase_order_id NOT IN (SELECT id FROM purchase_orders);

CREATE TABLE vouchers_new (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  voucher_number TEXT NOT NULL,
  voucher_type TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  party_ledger TEXT NOT NULL DEFAULT '',
  narration TEXT NOT NULL DEFAULT '',
  is_invoice INTEGER NOT NULL DEFAULT 0,
  is_cancelled INTEGER NOT NULL DEFAULT 0,
  is_optional INTEGER NOT NULL DEFAULT 0
);
INSERT INTO vouchers_new (id, company_id, guid, alter_id, synced_at, voucher_number, voucher_type, date, party_ledger, narration, is_invoice, is_cancelled, is_optional) SELECT id, company_id, guid, alter_id, synced_at, voucher_number, voucher_type, date, party_ledger, narration, is_invoice, is_cancelled, is_optional FROM vouchers;
DROP TABLE vouchers;
ALTER TABLE vouchers_new RENAME TO vouchers;
CREATE UNIQUE INDEX vouchers_guid_key ON vouchers (company_id, guid) WHERE guid <> '';
CREATE UNIQUE INDEX vouchers_number_key ON vouchers (company_id, voucher_number, voucher_type) WHERE guid = '';
CREATE INDEX vouchers_company_idx ON vouchers (company_id);
CREATE INDEX vouchers_company_date_idx ON vouchers (company_id, date);
CREATE INDEX vouchers_flags_idx ON vouchers (company_id, is_cancelled, is_optional);

CREATE TABLE purchase_orders_new (
  id INTEGER PRIMARY KEY,
  company_id INTEGER NOT NULL REFERENCES companies (id) ON DELETE CASCADE,
  guid TEXT NOT NULL DEFAULT '',
  alter_id INTEGER NOT NULL DEFAULT 0,
  synced_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  voucher_number TEXT NOT NULL,
  date TEXT NOT NULL DEFAULT '',
  party_ledger TEXT NOT NULL DEFAULT '',
  narration TEXT NOT NULL DEFAULT '',
  order_due_date TEXT NOT NULL DEFAULT '',
  is_cancelled INTEGER NOT NULL DEFAULT 0,
  is_optional INTEGER NOT NULL DEFAULT 0
);
INSERT INTO purchase_orders_new (id, company_id, guid, alter_id, synced_at, voucher_number, date, party_ledger, narration, order_due_date, is_cancelled, is_optional) SELECT id, company_id, guid, alter_id, synced_at, voucher_number, date, party_ledger, narration, order_due_date, is_cancelled, is_optional FROM purchase_orders;
DROP TABLE purchase_orders;
ALTER TABLE purchase_orders_new RENAME TO purchase_orders;
CREATE UNIQUE INDEX purchase_orders_guid_key ON purchase_orders (company_id, guid) WHERE guid <> '';
CREATE UNIQUE INDEX purchase_orders_number_key ON purchase_orders (company_id, voucher_number) WHERE guid = '';
CREATE INDEX purchase_orders_company_idx ON purchase_orders (company_id);

CREATE TRIGGER stock_values_line_added AFTER INSERT ON voucher_inventory_entries BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = NEW.company_id AND stale = 0 AND date >= (SELECT date FROM vouchers WHERE id = NEW.voucher_id);
END;
CREATE TRIGGER stock_values_line_removed AFTER DELETE ON voucher_inventory_entries BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = OLD.company_id AND stale = 0 AND date >= (SELECT date FROM vouchers WHERE id = OLD.voucher_id);
END;
CREATE TRIGGER stock_values_voucher_moved AFTER UPDATE OF date ON vouchers
WHEN OLD.date <> NEW.date AND EXISTS (SELECT 1 FROM voucher_inventory_entries WHERE voucher_id = OLD.id) BEGIN
  UPDATE stock_values SET stale = 1 WHERE company_id = OLD.company_id AND stale = 0 AND date >= min(OLD.date, NEW.date);
END;
`,
  },
];

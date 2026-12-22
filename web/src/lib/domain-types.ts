// Application-level types returned by API routes.
// These are transformed from raw DB rows.

// ── Sync ─────────────────────────────────────────────────────────────────────

export interface SyncRun {
  id: number;
  company_name: string;
  entity_type: string;
  started_at: string;
  finished_at: string | null;
  status: "running" | "completed" | "failed" | "partial";
  records_synced: number;
  error_message: string | null;
}

export interface SyncCheckpoint {
  id: number;
  company_name: string;
  entity_type: string;
  last_alter_id: number;
  last_synced_at: string | null;
}

export interface SyncHealth {
  status: "healthy" | "degraded" | "failing" | "unknown";
  /** Newest successful read; while a company fails, the last good read of what fails. */
  lastSyncAt: string | null;
  companies: { name: string; status: "ok" | "stale" | "failing" | "never"; lastSyncAt: string | null; lastError: { at: string; entity: string; message: string } | null; skipped: number }[];
  checkpoints: SyncCheckpoint[];
  failedToday: number;
}

// ── Versions ──────────────────────────────────────────────────────────────────

export interface EntityVersion {
  id: number;
  entity_type: string;
  company_name: string;
  entity_name: string;
  guid: string;
  alter_id: number;
  xml_hash: string;
  xml: string;
  normalized_json: Record<string, unknown>;
  unknown_fields: Record<string, unknown>;
  parser_version: string;
  sync_run_id: number | null;
  created_at: string;
}

export interface RawArchive {
  id: number;
  entity_type: string;
  company_name: string;
  entity_name: string;
  guid: string;
  master_id: string;
  alter_id: number;
  xml: string;
  xml_hash: string;
  unknown_fields: Record<string, unknown>;
  parser_version: string;
  sync_run_id: number | null;
  created_at: string;
  updated_at: string;
}

// ── Entity counts ─────────────────────────────────────────────────────────────

export interface EntityCounts {
  companies: number;
  ledgers: number;
  vouchers: number;
  purchase_orders: number;
  stock_items: number;
  stock_groups: number;
  ledger_groups: number;
  godowns: number;
  units: number;
  voucher_types: number;
}

// ── Dashboard ─────────────────────────────────────────────────────────────────

export interface PartyBalance {
  /** Ledger id. */
  id: number;
  name: string;
  /** Decimal text. */
  balance: string;
  currency: string;
}

export interface DashboardData {
  entityCounts: Record<string, number>;
  topCustomers: PartyBalance[];
  topSuppliers: PartyBalance[];
}

// ── Voucher types ─────────────────────────────────────────────────────────────

export interface VoucherType {
  id: number;
  company_name: string;
  name: string;
  guid: string;
  parent: string;
  numbering_method: string;
  is_active: boolean;
  alter_id: number;
  synced_at: string;
}

// ── Unit ──────────────────────────────────────────────────────────────────────

export interface Unit {
  id: number;
  company_name: string;
  name: string;
  guid: string;
  gst_unit_name: string;
  formal_name: string;
  is_simple_unit: boolean;
  alter_id: number;
  synced_at: string;
}

// ── Purchase Order ────────────────────────────────────────────────────────────

export interface PurchaseOrderItem {
  id: number;
  po_id: number;
  stock_item_name: string;
  quantity: number;
  billed_qty: number;
  rate: number;
  amount: number;
  godown_name: string;
}

export interface PurchaseOrder {
  id: number;
  company_name: string;
  voucher_number: string;
  date: string;
  party_ledger: string;
  narration: string;
  order_due_date: string;
  is_cancelled: boolean;
  is_optional: boolean;
  guid: string;
  alter_id: number;
  synced_at: string;
  items?: PurchaseOrderItem[];
  total_amount?: number;
}

// ── Voucher detail ────────────────────────────────────────────────────────────

export interface LedgerEntry {
  id: number;
  voucher_id: number;
  ledger_name: string;
  is_deemed_positive: boolean;
  amount: number;
}

export interface InventoryEntry {
  id: number;
  voucher_id: number;
  stock_item_name: string;
  is_deemed_positive: boolean;
  quantity: number;
  rate: number;
  amount: number;
  godown_name: string;
}

export interface GstDetail {
  id: number;
  voucher_id: number;
  hsn_code: string;
  taxable_value: number;
  igst_amount: number;
  cgst_amount: number;
  sgst_amount: number;
  gst_type: string;
}

export interface VoucherDetail {
  id: number;
  company_name: string;
  voucher_number: string;
  voucher_type: string;
  date: string;
  party_ledger: string;
  narration: string;
  is_invoice: boolean;
  is_cancelled: boolean;
  is_optional: boolean;
  guid: string;
  alter_id: number;
  synced_at: string;
  ledger_entries: LedgerEntry[];
  inventory_entries: InventoryEntry[];
  gst_details: GstDetail[];
  total_amount: number;
}

// ── Ledger detail ─────────────────────────────────────────────────────────────

export interface LedgerDetail {
  id: number;
  company_name: string;
  name: string;
  guid: string;
  parent: string;
  is_deemed_positive: boolean;
  opening_balance: number;
  closing_balance: number;
  gst_registration_type: string;
  gstin: string;
  pan: string;
  mobile: string;
  email: string;
  country: string;
  state: string;
  pincode: string;
  address: string[];
  alter_id: number;
  synced_at: string;
}

// ── Stock item detail ─────────────────────────────────────────────────────────

export interface StockItemDetail {
  id: number;
  company_name: string;
  name: string;
  guid: string;
  parent: string;
  category: string;
  base_units: string;
  gst_applicable: string;
  gst_type_of_supply: string;
  hsn_code: string;
  description: string;
  opening_balance: number;
  opening_rate: number;
  opening_value: number;
  closing_balance: number;
  closing_rate: number;
  closing_value: number;
  alter_id: number;
  synced_at: string;
}

// ── Godown ────────────────────────────────────────────────────────────────────

export interface Godown {
  id: number;
  company_name: string;
  name: string;
  guid: string;
  parent: string;
  has_no_stock: boolean;
  alter_id: number;
  synced_at: string;
}

// ── Entity type label map ─────────────────────────────────────────────────────

export const ENTITY_LABELS: Record<string, string> = {
  ledger: "Ledger",
  ledger_group: "Ledger Group",
  voucher: "Voucher",
  stock_item: "Stock Item",
  stock_group: "Stock Group",
  company: "Company",
  godown: "Godown",
  unit: "Unit",
  voucher_type: "Voucher Type",
  purchase_order: "Purchase Order",
};

export const ENTITY_COLORS: Record<string, string> = {
  ledger: "var(--chart-1)",
  voucher: "var(--chart-2)",
  stock_item: "var(--chart-3)",
  company: "var(--chart-4)",
  godown: "var(--chart-5)",
  unit: "var(--chart-1)",
  voucher_type: "var(--chart-2)",
  purchase_order: "var(--chart-3)",
  ledger_group: "var(--chart-4)",
  stock_group: "var(--chart-5)",
};

/**
 * What to ask Tally for, and where each answer goes in the contract record
 * (agent/contract/entities.schema.json). Field names come from the v1 TDL
 * (ta-data/tallysync_exports.tdl, live-validated), but v1 read them through
 * custom report XML tags; an inline Collection answers with native method
 * tags, so `paths` lists every tag we accept. All of this is unverified
 * against a real Tally until the Plan 0 trial.
 */
export type EntityName =
  | "ledger_groups" | "ledgers" | "units" | "stock_groups" | "godowns"
  | "voucher_types" | "stock_items" | "vouchers" | "purchase_orders"
  /** Only for finding open companies (Task 8). Not part of ENTITY_ORDER and not sent to the cloud. */
  | "companies";

/** Foreign-key order (v1): a row's parents are synced before it. */
export const ENTITY_ORDER: readonly EntityName[] = Object.freeze([
  "ledger_groups", "units", "stock_groups", "godowns", "voucher_types", "stock_items", "ledgers", "vouchers", "purchase_orders",
]);

export type Kind = "text" | "bool" | "amount" | "rate" | "int" | "date" | "list";

export interface FieldSpec {
  /** Contract property name. */
  readonly out: string;
  /** Tally method name used in FETCH (relative to the parent for child fields). */
  readonly fetch: string;
  /** XML paths to read, first non-empty wins. "A/B" is child B of child A. A single segment also falls back to the attribute of that name. */
  readonly paths: readonly string[];
  readonly kind: Kind;
  /** Kept in the contract (null) but never asked of Tally: asking for it freezes the live TallyPrime 7 (Plan 0). */
  readonly unsafe?: true;
}

export interface ChildSpec {
  /** Contract array property. */
  readonly key: string;
  /** Tags of the child elements, relative to the record ("A/B" for nested). */
  readonly paths: readonly string[];
  /** FETCH prefix, or null when this child is not requested (needs the trial). */
  readonly fetchPrefix: string | null;
  readonly fields: readonly FieldSpec[];
  /** Child entries without this field are dropped (and reported). */
  readonly required: string | null;
}

export interface EntitySpec {
  readonly name: EntityName;
  /** Collection name and request ID. Must match the guard's TS prefix rule. */
  readonly tsName: string;
  /** Tally object type for COLLECTION/TYPE. Must be in the guard's COLLECTION_TYPES. */
  readonly type: string;
  /** XML element of one object in the response. */
  readonly tag: string;
  readonly key: readonly string[];
  readonly fields: readonly FieldSpec[];
  readonly children: readonly ChildSpec[];
  readonly filter?: { readonly name: string; readonly formula: string };
}

const f = (out: string, fetch: string, kind: Kind = "text", ...more: string[]): FieldSpec => ({
  out, fetch, kind, paths: [fetch.toUpperCase(), ...more],
});
const nameField: FieldSpec = f("name", "Name");
const master = (): FieldSpec[] => [nameField, f("guid", "GUID"), f("alter_id", "AlterID", "int")];

const ledgerEntry: ChildSpec = {
  key: "ledger_entries",
  paths: ["ALLLEDGERENTRIES.LIST", "LEDGERENTRIES.LIST"],
  fetchPrefix: "AllLedgerEntries",
  required: "ledger_name",
  fields: [f("ledger_name", "LedgerName"), f("is_deemed_positive", "IsDeemedPositive", "bool"), f("amount", "Amount", "amount")],
};
const INV = ["ALLINVENTORYENTRIES.LIST", "INVENTORYENTRIES.LIST"] as const;
const inventoryEntry: ChildSpec = {
  key: "inventory_entries",
  paths: INV,
  fetchPrefix: "AllInventoryEntries",
  required: "stock_item_name",
  fields: [
    f("stock_item_name", "StockItemName"), f("is_deemed_positive", "IsDeemedPositive", "bool"), f("quantity", "ActualQty", "amount"),
    f("rate", "Rate", "rate"), f("amount", "Amount", "amount"), f("godown_name", "GodownName"),
  ],
};
// v1's parser reads GST from GSTTAXDETAILS.LIST inside inventory entries; the v1 TDL never fetched it, so it is not requested yet.
const gstDetail: ChildSpec = {
  key: "gst_details",
  paths: INV.map((p) => `${p}/GSTTAXDETAILS.LIST`),
  fetchPrefix: null,
  required: null,
  fields: [
    f("hsn_code", "HSNCode"), f("taxable_value", "TaxableValue", "amount"), f("igst_amount", "IGSTAmount", "amount"),
    f("cgst_amount", "CGSTAmount", "amount"), f("sgst_amount", "SGSTAmount", "amount"), f("gst_type", "TaxType"),
  ],
};
const poItem: ChildSpec = {
  key: "items",
  paths: INV,
  fetchPrefix: "AllInventoryEntries",
  required: "stock_item_name",
  fields: [
    f("stock_item_name", "StockItemName"), f("quantity", "ActualQty", "amount"), f("billed_qty", "BilledQty", "amount"),
    f("rate", "Rate", "rate"), f("amount", "Amount", "amount"), f("godown_name", "GodownName"),
  ],
};

const spec = (s: Omit<EntitySpec, "key" | "children"> & { key?: readonly string[]; children?: readonly ChildSpec[] }): EntitySpec => ({
  key: ["name"], children: [], ...s,
});

export const ENTITY_SPECS: Readonly<Record<EntityName, EntitySpec>> = Object.freeze({
  ledger_groups: spec({
    name: "ledger_groups", tsName: "TSLedgerGroups", type: "Group", tag: "GROUP",
    fields: [...master(), f("parent", "Parent"), f("is_deemed_positive", "IsDeemedPositive", "bool"), f("is_revenue", "IsRevenue", "bool"), f("affects_stock", "AffectsStock", "bool")],
  }),
  ledgers: spec({
    name: "ledgers", tsName: "TSLedgers", type: "Ledger", tag: "LEDGER",
    fields: [
      ...master(), f("parent", "Parent"), f("is_deemed_positive", "IsDeemedPositive", "bool"),
      // Plan 0, 2026-12-19: a Ledger collection that fetches OpeningBalance never answers and Tally stops responding (ClosingBalance is treated the same).
      { ...f("opening_balance", "OpeningBalance", "amount"), unsafe: true }, { ...f("closing_balance", "ClosingBalance", "amount"), unsafe: true },
      f("gst_registration_type", "GSTRegistrationType"),
      { out: "gstin", fetch: "GSTIN", kind: "text", paths: ["GSTIN", "LEDGSTREGDETAILS.LIST/GSTIN"] },
      f("pan", "IncomeTaxNumber"), f("mobile", "LedgerMobile"),
      { out: "email", fetch: "LedgerEmail", kind: "text", paths: ["LEDGEREMAIL", "LEDMAILINGDETAILS.LIST/EMAIL"] },
      f("country", "CountryName"), f("state", "LedgerStateName"), f("pincode", "PINCode"),
      { out: "address", fetch: "Address", kind: "list", paths: ["ADDRESS.LIST/ADDRESS", "LEDMAILINGDETAILS.LIST/ADDRESS.LIST/ADDRESS"] },
    ],
  }),
  units: spec({
    name: "units", tsName: "TSUnits", type: "Unit", tag: "UNIT",
    fields: [...master(), f("gst_unit_name", "GSTUnitName"), f("formal_name", "FormalName"), f("is_simple_unit", "IsSimpleUnit", "bool")],
  }),
  stock_groups: spec({
    name: "stock_groups", tsName: "TSStockGroups", type: "StockGroup", tag: "STOCKGROUP",
    fields: [...master(), f("parent", "Parent"), f("is_addable", "IsAddable", "bool")],
  }),
  godowns: spec({
    name: "godowns", tsName: "TSGodowns", type: "Godown", tag: "GODOWN",
    // v1 renamed $HasNoSpace to HASNOSTOCK in its report; a native collection answers HASNOSPACE.
    fields: [...master(), f("parent", "Parent"), { out: "has_no_stock", fetch: "HasNoSpace", kind: "bool", paths: ["HASNOSTOCK", "HASNOSPACE"] }],
  }),
  voucher_types: spec({
    name: "voucher_types", tsName: "TSVoucherTypes", type: "VoucherType", tag: "VOUCHERTYPE",
    fields: [...master(), f("parent", "Parent"), f("numbering_method", "NumberingMethod"), f("is_active", "IsActive", "bool")],
  }),
  stock_items: spec({
    name: "stock_items", tsName: "TSStockItems", type: "StockItem", tag: "STOCKITEM",
    fields: [
      ...master(), f("parent", "Parent"), f("category", "Category"), f("base_units", "BaseUnits"), f("gst_applicable", "GSTApplicable"),
      f("gst_type_of_supply", "GSTTypeOfSupply"),
      { out: "hsn_code", fetch: "HSNCode", kind: "text", paths: ["HSNCODE", "GSTDETAILS.LIST/HSNCODE"] },
      f("description", "Description"),
      // Calculated by Tally like the ledger balances, so not requested until a Stock Summary report is tried on a company with stock (D64).
      { ...f("opening_balance", "OpeningBalance", "amount"), unsafe: true }, { ...f("opening_rate", "OpeningRate", "rate"), unsafe: true }, { ...f("opening_value", "OpeningValue", "amount"), unsafe: true },
      { ...f("closing_balance", "ClosingBalance", "amount"), unsafe: true }, { ...f("closing_rate", "ClosingRate", "rate"), unsafe: true }, { ...f("closing_value", "ClosingValue", "amount"), unsafe: true },
    ],
  }),
  vouchers: spec({
    name: "vouchers", tsName: "TSVouchers", type: "Voucher", tag: "VOUCHER", key: ["voucher_number", "voucher_type"],
    fields: [
      f("voucher_number", "VoucherNumber"), f("voucher_type", "VoucherTypeName"), f("guid", "GUID"), f("alter_id", "AlterID", "int"),
      f("date", "Date", "date"), f("party_ledger", "PartyLedgerName"), f("narration", "Narration"),
      f("is_invoice", "IsInvoice", "bool"), f("is_cancelled", "IsCancelled", "bool"), f("is_optional", "IsOptional", "bool"),
    ],
    children: [ledgerEntry, inventoryEntry, gstDetail],
  }),
  companies: spec({
    name: "companies", tsName: "TSCompanies", type: "Company", tag: "COMPANY",
    fields: [nameField, f("guid", "GUID"), f("books_from", "StartingFrom", "date")],
  }),
  purchase_orders: spec({
    name: "purchase_orders", tsName: "TSPurchaseOrders", type: "Voucher", tag: "VOUCHER", key: ["voucher_number"],
    filter: { name: "TSIsPO", formula: '$VoucherTypeName = "Purchase Order"' },
    fields: [
      f("voucher_number", "VoucherNumber"), f("guid", "GUID"), f("alter_id", "AlterID", "int"), f("date", "Date", "date"),
      f("party_ledger", "PartyLedgerName"), f("narration", "Narration"), f("order_due_date", "OrderDueDate", "date"),
      f("is_cancelled", "IsCancelled", "bool"), f("is_optional", "IsOptional", "bool"),
    ],
    children: [poItem],
  }),
});

/** FETCH names for an entity: scalars first, then child fields as Prefix.Field. */
export function fetchList(e: EntitySpec): { scalars: string[]; all: string[] } {
  const scalars = [...new Set(e.fields.filter((x) => x.unsafe !== true).map((x) => x.fetch))];
  const nested = e.children.flatMap((c) => (c.fetchPrefix === null ? [] : c.fields.map((x) => `${c.fetchPrefix}.${x.fetch}`)));
  return { scalars, all: [...new Set([...scalars, ...NESTED_FETCH[e.name], ...nested])] };
}

/** Sub-collection fields needed by the nested fallbacks above (v1 TDL: LedGSTRegDetails, LedMailingDetails, GSTDetails). */
const NESTED_FETCH: Readonly<Record<EntityName, readonly string[]>> = {
  ledger_groups: [], units: [], stock_groups: [], godowns: [], voucher_types: [], vouchers: [], purchase_orders: [], companies: [],
  ledgers: ["LedGSTRegDetails.GSTIN", "LedMailingDetails.Email", "LedMailingDetails.Address"],
  stock_items: ["GSTDetails.HSNCode"],
};

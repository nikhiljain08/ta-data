const ORDER = ["companies", "ledger_groups", "ledgers", "stock_groups", "stock_items", "godowns", "units", "voucher_types", "vouchers", "purchase_orders"];

export function countRows(counts: Record<string, number> | undefined): { key: string; count: number }[] {
  if (!counts) return [];
  return ORDER.filter((k) => typeof counts[k] === "number" && counts[k] > 0).map((k) => ({ key: k, count: counts[k] as number }));
}

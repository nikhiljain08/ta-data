// Agent shapes (decimal strings, numeric ids, YYYYMMDD dates) -> the shapes the dashboard pages use.
export type AgentRow = Record<string, string | number | boolean | null | string[]>;
export type AgentList = { rows: AgentRow[]; total: number; totals: { currency: string; amount: string }[] };
export type AgentCompany = { id: number; name: string; currency: string; booksFrom: string; lastSyncAt: string | null; hasData: boolean };

export const num = (v: unknown): number => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
};
export const str = (v: unknown): string => (v === null || v === undefined ? "" : String(v));

const TYPE_MAP: Record<string, "sales" | "purchase" | "receipt" | "payment" | "journal"> = {
  sales: "sales", "sales invoice": "sales", "sales order": "sales", "sales return": "sales", "credit note": "sales",
  purchase: "purchase", "purchase invoice": "purchase", "purchase order": "purchase", "purchase return": "purchase", "debit note": "purchase",
  receipt: "receipt", payment: "payment", journal: "journal", contra: "journal",
};
export const normalizeVoucherType = (raw: unknown) => TYPE_MAP[str(raw).toLowerCase().trim()] ?? "journal";

// Tally dates are YYYYMMDD; the pages expect an ISO date.
export const isoDate = (d: unknown): string => {
  const s = str(d);
  return /^\d{8}$/.test(s) ? `${s.slice(0, 4)}-${s.slice(4, 6)}-${s.slice(6)}` : s;
};

export const initials = (name: string): string => name.split(/\s+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
const COLORS = ["#5B5BD6", "#0D9373", "#E07B39", "#C53030", "#2B6CB0", "#6B21A8"];
export const colorOf = (name: string): string => COLORS[[...name].reduce((s, c) => s + c.charCodeAt(0), 0) % COLORS.length] as string;

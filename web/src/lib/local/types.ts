// The only organisation: the data lives on this computer, so routes keep /o/local/c/<company|all>/...
export const ORG_ID = "local";

export type CompanyOption = { id: string; name: string; currency: string };

export type KpiRow = {
  company_id: string;
  name: string;
  currency: string;
  sales: number;
  purchases: number;
  receivable: number;
  payable: number;
  cash_bank: number;
  stock_value: number;
  last_sync_at: string | null;
};

export type Tone = "ok" | "warn" | "bad" | "info";
export type SyncStatus = "ok" | "stale" | "failing" | "never";

const LABELS: Record<SyncStatus, { text: string; tone: Tone }> = {
  never: { text: "Waiting for first sync", tone: "info" },
  failing: { text: "Sync failing", tone: "bad" },
  stale: { text: "Stale", tone: "warn" },
  ok: { text: "Up to date", tone: "ok" },
};
export const statusLabel = (s: SyncStatus) => LABELS[s];

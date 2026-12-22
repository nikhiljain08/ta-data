import type { ReportKind } from "./types";

export interface ReportInfo {
  slug: ReportKind;
  title: string;
  /** One line for the index. */
  summary: string;
  /** What exactly is counted; shown on the report page and the index. */
  definition: string;
  hasPeriod: boolean;
}

export const REPORTS: readonly ReportInfo[] = [
  {
    slug: "trial-balance",
    title: "Trial balance by group",
    summary: "Debit and credit totals for every ledger group.",
    definition:
      "Closing balances of all ledgers as of the last sync, netted per group and shown on the debit or the credit side. There is no period: balances are current. If total debit and total credit differ, the difference is shown.",
    hasPeriod: false,
  },
  {
    slug: "day-book",
    title: "Day book",
    summary: "Every voucher in date order.",
    definition:
      "All vouchers dated in the period, oldest first, with their debit-side amount. Cancelled and optional vouchers are left out and counted below the table.",
    hasPeriod: true,
  },
  {
    slug: "sales-register",
    title: "Sales register",
    summary: "Sales vouchers with their sales value.",
    definition:
      "Vouchers of a Sales type, custom types included and orders left out, dated in the period. Sales value is what the voucher posts to ledgers under Sales Accounts, so returns reduce it. Over a financial year it equals the Sales figure on the Dashboard.",
    hasPeriod: true,
  },
  {
    slug: "purchase-register",
    title: "Purchase register",
    summary: "Purchase vouchers with their purchase value.",
    definition:
      "Vouchers of a Purchase type, custom types included and orders left out, dated in the period. Purchase value is what the voucher posts to ledgers under Purchase Accounts, so returns reduce it. Over a financial year it equals the Purchases figure on the Dashboard.",
    hasPeriod: true,
  },
  {
    slug: "outstanding",
    title: "Outstanding receivables and payables",
    summary: "What parties owe you and what you owe them.",
    definition:
      "Ledgers under Sundry Debtors (receivable) or Sundry Creditors (payable), by their current closing balance. There is no ageing: Tally data synced here has no bill dates. A balance on the opposite side is an advance; it is listed but not netted into the outstanding total.",
    hasPeriod: false,
  },
];

export function reportBySlug(slug: string): ReportInfo | undefined {
  return REPORTS.find((r) => r.slug === slug);
}

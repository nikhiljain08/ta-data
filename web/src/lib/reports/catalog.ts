import type { ReportKind } from "./types";

export type ReportGroup = "statements" | "registers" | "dues";

/** The index in reading order. */
export const REPORT_GROUPS: readonly { key: ReportGroup; label: string }[] = [
  { key: "statements", label: "How the business stands" },
  { key: "registers", label: "Vouchers in a period" },
  { key: "dues", label: "Money owed" },
];

export interface ReportInfo {
  slug: ReportKind;
  title: string;
  group: ReportGroup;
  /** One line for the index. */
  summary: string;
  /** What exactly is counted; shown on the report page and the index. */
  definition: string;
  hasPeriod: boolean;
}

export const REPORTS: readonly ReportInfo[] = [
  {
    slug: "trial-balance",
    group: "statements",
    title: "Trial balance by group",
    summary: "Debit and credit totals for every ledger group.",
    definition:
      "Closing balances of all ledgers as of the last sync, netted per group and shown on the debit or the credit side. There is no period: balances are current. If total debit and total credit differ, the difference is shown.",
    hasPeriod: false,
  },
  {
    slug: "day-book",
    group: "registers",
    title: "Day book",
    summary: "Every voucher in date order.",
    definition:
      "All vouchers dated in the period, oldest first, with their debit-side amount. Cancelled and optional vouchers are left out and counted below the table.",
    hasPeriod: true,
  },
  {
    slug: "sales-register",
    group: "registers",
    title: "Sales register",
    summary: "Sales vouchers with their sales value.",
    definition:
      "Vouchers of a Sales type and credit notes against sales, custom types included, orders and delivery notes left out, dated in the period. Sales value is what the voucher posts to ledgers under Sales Accounts, so returns reduce it. Over a financial year it equals the Sales figure on the Dashboard.",
    hasPeriod: true,
  },
  {
    slug: "purchase-register",
    group: "registers",
    title: "Purchase register",
    summary: "Purchase vouchers with their purchase value.",
    definition:
      "Vouchers of a Purchase type and debit notes against purchases, custom types included, orders and receipt notes left out, dated in the period. Purchase value is what the voucher posts to ledgers under Purchase Accounts, so returns reduce it. Over a financial year it equals the Purchases figure on the Dashboard.",
    hasPeriod: true,
  },
  {
    slug: "outstanding",
    group: "dues",
    title: "Outstanding receivables and payables",
    summary: "What parties owe you and what you owe them.",
    definition:
      "Ledgers under Sundry Debtors (receivable) or Sundry Creditors (payable), by their current closing balance. There is no ageing: Tally data synced here has no bill dates. A balance on the opposite side is an advance; it is listed but not netted into the outstanding total.",
    hasPeriod: false,
  },
  {
    slug: "profit-loss",
    group: "statements",
    title: "Profit and loss",
    summary: "Income and expense by group, with gross and net profit.",
    definition:
      "Vouchers dated in the period (not cancelled, not optional, and not of a type that posts nothing, such as orders, delivery notes and memorandums), added up per group with sub-groups rolled into their main group: Sales Accounts, Direct Incomes, Purchase Accounts, Direct Expenses, Indirect Incomes and Indirect Expenses. Gross profit is sales, direct income and closing stock less opening stock, purchases and direct expenses; net profit also takes indirect income and expense. Opening and closing stock are Tally's own values, kept for month ends and for today; when a value is missing, both profits leave stock out and the page says why. One statement per currency.",
    hasPeriod: true,
  },
  {
    slug: "balance-sheet",
    group: "statements",
    title: "Balance sheet",
    summary: "Assets and liabilities from current balances.",
    definition:
      "Closing balances of all ledgers as of the last sync, added up per group under the main asset and liability groups. There is no period. If assets and liabilities differ, the difference is shown and never forced to zero: profit for the period is not carried into capital here. One statement per currency.",
    hasPeriod: false,
  },
];

export function reportBySlug(slug: string): ReportInfo | undefined {
  return REPORTS.find((r) => r.slug === slug);
}

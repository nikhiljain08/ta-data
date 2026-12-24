import Link from "next/link";
import { ArrowUpRight, BookOpenText, FileText, HandCoins, Landmark, ReceiptIndianRupee, Scale, ShoppingBag, TrendingUp, type LucideIcon } from "lucide-react";
import type { ReportInfo } from "@/lib/reports/catalog";
import type { ReportKind } from "@/lib/reports/types";

const ICONS: Partial<Record<ReportKind, LucideIcon>> = {
  "trial-balance": Scale,
  "profit-loss": TrendingUp,
  "balance-sheet": Landmark,
  "day-book": BookOpenText,
  "sales-register": ReceiptIndianRupee,
  "purchase-register": ShoppingBag,
  outstanding: HandCoins,
};

/** One report on the index; the whole white card opens it. */
export function ReportCard({ report }: { report: ReportInfo }) {
  const Icon = ICONS[report.slug] ?? FileText;
  return (
    <Link href={`/reports/${report.slug}`} className="group flex h-full min-h-44 flex-col justify-between gap-6 rounded-2xl bg-surface p-5 transition-colors hover:bg-accent">
      <span aria-hidden className="flex items-start justify-between">
        <span className="flex size-12 items-center justify-center rounded-full bg-iris-light text-iris-foreground"><Icon className="size-5" /></span>
        <span className="flex size-10 items-center justify-center rounded-full bg-card transition-colors group-hover:bg-ink group-hover:text-ink-foreground"><ArrowUpRight className="size-4" /></span>
      </span>
      <span>
        <span className="block text-lg font-bold leading-snug tracking-tight">{report.title}</span>
        <span className="mt-1 block text-sm text-muted-foreground">{report.summary}</span>
      </span>
    </Link>
  );
}

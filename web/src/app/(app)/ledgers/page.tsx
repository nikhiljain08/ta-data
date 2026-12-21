"use client";

import { useUrlState } from "@/hooks/use-url-state";
import { pickOne } from "@/lib/url-state";
import { csvFileName, downloadCsv, toCsv } from "@/lib/csv";
import { Suspense, useState, useMemo, useEffect } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  X,
  Calendar,
  Download,
  ExternalLink,
  FileDown,
  TrendingUp,
  Clock,
  Receipt,
  ArrowUpDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrency } from "@/lib/data";
import { useLedgers, useVouchers, type Voucher } from "@/hooks/use-tally-data";
import { cn } from "@/lib/utils";

// Types
type BalType = "Dr" | "Cr";

interface Ledger {
  id: string;
  name: string;
  group: string;
  debit: number;
  credit: number;
  balance: number;
  balType: BalType;
  city: string;
  gstin: string;
}

const GROUP_ORDER = [
  "Sundry Debtors",
  "Sundry Creditors",
  "Bank Accounts",
  "Sales Accounts",
  "Purchase Accounts",
];

const TYPE_FILTERS = [
  { key: "all", label: "All" },
  { key: "Assets", label: "Assets" },
  { key: "Liabilities", label: "Liabilities" },
  { key: "Income", label: "Income" },
  { key: "Expenses", label: "Expenses" },
] as const;

type TypeFilter = (typeof TYPE_FILTERS)[number]["key"];

// Group → account type mapping
const GROUP_CATEGORY: Record<string, TypeFilter> = {
  "Sundry Debtors": "Assets",
  "Bank Accounts": "Assets",
  "Sundry Creditors": "Liabilities",
  "Sales Accounts": "Income",
  "Purchase Accounts": "Expenses",
};

function DrCrBadge({ type }: { type: BalType }) {
  return (
    <span
      className={cn(
        "inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold",
        type === "Dr"
          ? "bg-danger/10 text-danger"
          : "bg-success/10 text-success"
      )}
    >
      {type}
    </span>
  );
}

// Mini KPI card for side panel
function MiniKpi({
  label,
  value,
  sub,
  icon: Icon,
}: {
  label: string;
  value: string;
  sub?: string;
  icon: React.ElementType;
}) {
  return (
    <div className="bg-muted/50 rounded-lg p-3">
      <div className="flex items-center gap-1.5 mb-1">
        <Icon className="h-3 w-3 text-muted-foreground" />
        <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          {label}
        </span>
      </div>
      <p className="num text-sm font-semibold text-foreground">{value}</p>
      {sub && <p className="text-[10px] text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

// Side panel
function LedgerPanel({
  ledger,
  vouchers,
  onClose,
}: {
  ledger: Ledger;
  vouchers: Voucher[];
  onClose: () => void;
}) {
  // Related vouchers (where party name matches)
  const related = vouchers.filter(
    (v) => v.party === ledger.name
  );

  return (
    <motion.div
      key={ledger.id}
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 16 }}
      transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
      className={cn(
        "flex flex-col bg-card overflow-hidden",
        "fixed inset-x-0 bottom-0 top-12 z-40 border-t border-border",
        "md:relative md:inset-auto md:top-auto md:z-auto md:w-[300px] md:shrink-0 md:border-t-0 md:border-l"
      )}
    >
      {/* Header */}
      <div className="flex items-start justify-between p-4 border-b border-border">
        <div>
          <h3 className="text-sm font-semibold text-foreground leading-tight">
            {ledger.name}
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">{ledger.group}</p>
          {ledger.city !== "—" && (
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {ledger.city}
            </p>
          )}
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {/* 4 KPI cards */}
        <section>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Key Metrics
          </p>
          <div className="grid grid-cols-2 gap-2">
            <MiniKpi
              label="Outstanding"
              value={formatCurrency(ledger.balance, true)}
              icon={TrendingUp}
            />
            <MiniKpi
              label="Transactions"
              value={related.length > 0 ? String(related.length) : "—"}
              icon={Clock}
            />
            <MiniKpi
              label="YTD purchases"
              value={
                ledger.group === "Purchase Accounts"
                  ? formatCurrency(ledger.debit, true)
                  : formatCurrency(ledger.credit, true)
              }
              icon={ArrowUpDown}
            />
            <MiniKpi
              label="YTD activity"
              value={ledger.balType === "Dr" ? formatCurrency(ledger.debit, true) : formatCurrency(ledger.credit, true)}
              icon={Receipt}
            />
          </div>
        </section>

        {/* Recent vouchers */}
        <section>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Recent Entries
          </p>
          <div className="rounded-lg border border-border overflow-hidden">
            {related.length > 0 ? (
              related.map((v, i) => (
                <div
                  key={v.id}
                  className={cn(
                    "flex items-center justify-between px-3 py-2",
                    i > 0 && "border-t border-border"
                  )}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-foreground num">
                      {v.number}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{v.date}</p>
                  </div>
                  <span className="num text-xs font-medium text-foreground ml-2 shrink-0">
                    {formatCurrency(v.amount, true)}
                  </span>
                </div>
              ))
            ) : (
              <div className="px-3 py-3 text-xs text-muted-foreground text-center">
                No transactions in current view
              </div>
            )}
          </div>
        </section>

        {/* GSTIN */}
        {ledger.gstin !== "—" && (
          <div className="px-3 py-2 bg-muted/30 rounded-lg">
            <p className="text-[10px] text-muted-foreground">GSTIN</p>
            <p className="text-xs font-mono text-foreground mt-0.5">{ledger.gstin}</p>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex gap-2 p-4 border-t border-border">
        <Button variant="ghost" size="sm" className="flex-1 gap-1.5" nativeButton={false} render={<Link href={`/ledger/${ledger.id}`} />}>
          <ExternalLink className="h-3.5 w-3.5" />
          Open full page
        </Button>
        <Button size="sm" className="flex-1 gap-1.5">
          <FileDown className="h-3.5 w-3.5" />
          Statement
        </Button>
      </div>
    </motion.div>
  );
}

export default function LedgersPage() {
  return (
    <Suspense fallback={null}>
      <LedgersView />
    </Suspense>
  );
}

function LedgersView() {
  const { data: allLedgers = [], isLoading } = useLedgers();
  const { data: vouchers = [] } = useVouchers();
  const [typeParam, setTypeParam] = useUrlState("type");
  const typeFilter: TypeFilter = pickOne(typeParam, TYPE_FILTERS.map((f) => f.key), "all");
  const setTypeFilter = (t: TypeFilter) => setTypeParam(t === "all" ? null : t);
  const [urlQ, setUrlQ] = useUrlState("q");
  const [search, setSearch] = useState(urlQ);
  useEffect(() => {
    if (search === urlQ) return;
    const t = setTimeout(() => setUrlQ(search || null), 250);
    return () => clearTimeout(t);
  }, [search, urlQ, setUrlQ]);
  const [selectedLedger, setSelectedLedger] = useState<Ledger | null>(null);
  const [datePeriod] = useState("FY 2025-26");

  // Filter ledgers
  const filtered = useMemo<Ledger[]>(() => {
    let data = allLedgers as Ledger[];
    if (typeFilter !== "all") {
      data = data.filter(
        (l) => GROUP_CATEGORY[l.group] === typeFilter
      );
    }
    if (search.trim()) {
      const q = search.toLowerCase();
      data = data.filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.group.toLowerCase().includes(q) ||
          l.gstin.toLowerCase().includes(q)
      );
    }
    return data;
  }, [allLedgers, search, typeFilter]);

  // Group by account group
  const grouped = useMemo(() => {
    const map = new Map<string, Ledger[]>();
    for (const l of filtered) {
      const arr = map.get(l.group) ?? [];
      arr.push(l);
      map.set(l.group, arr);
    }
    // Sort by GROUP_ORDER
    return GROUP_ORDER.filter((g) => map.has(g)).map((g) => ({
      group: g,
      items: map.get(g)!,
      totalDebit: map.get(g)!.reduce((s, l) => s + l.debit, 0),
      totalCredit: map.get(g)!.reduce((s, l) => s + l.credit, 0),
    }));
  }, [filtered]);

  return (
    <div className="flex flex-col h-full page-enter">
      {/* Filter row */}
      <div className="flex items-center gap-2 md:gap-3 px-4 md:px-6 py-3 border-b border-border shrink-0 overflow-x-auto">
        {/* Search */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search ledgers…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8 h-7 text-xs w-52"
          />
          {search && (
            <button
              onClick={() => setSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Type filter chips */}
        <div className="flex items-center gap-1">
          {TYPE_FILTERS.map((f) => (
            <button
              key={f.key}
              onClick={() => setTypeFilter(f.key)}
              className={cn(
                "px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-150 border",
                typeFilter === f.key
                  ? "bg-primary/10 text-primary border-primary/30"
                  : "bg-muted/50 text-muted-foreground border-border hover:bg-muted hover:text-foreground"
              )}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="flex-1" />

        {/* Date period chip */}
        <button className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border bg-muted/50 text-muted-foreground border-border hover:bg-muted hover:text-foreground transition-colors">
          <Calendar className="h-3 w-3" />
          {datePeriod}
        </button>

        <Button
          variant="outline"
          size="sm"
          className="gap-1.5"
          disabled={filtered.length === 0}
          title="Downloads the rows shown"
          onClick={() =>
            downloadCsv(
              csvFileName("ledgers"),
              toCsv(
                ["Name", "Group", "GSTIN", "City", "Debit", "Credit", "Balance", "Dr/Cr"],
                filtered.map((l) => [l.name, l.group, l.gstin, l.city, l.debit.toFixed(2), l.credit.toFixed(2), l.balance.toFixed(2), l.balType]),
              ),
            )
          }
        >
          <Download className="h-3.5 w-3.5" />
          Export
        </Button>
      </div>

      {/* Main content: table + side panel */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Table area */}
        <div className="flex-1 overflow-auto">
          <table className="w-full min-w-[480px] text-sm border-collapse">
            {/* Sticky header */}
            <thead className="sticky top-0 z-10 bg-card border-b border-border">
              <tr>
                <th className="px-4 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Ledger Name
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Debit
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Credit
                </th>
                <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Balance
                </th>
                <th className="px-4 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Dr/Cr
                </th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence>
                {isLoading ? (
                  <tr>
                    <td colSpan={5} className="px-4 py-16 text-center text-sm text-muted-foreground">
                      Loading ledgers…
                    </td>
                  </tr>
                ) : grouped.length === 0 ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-4 py-16 text-center text-sm text-muted-foreground"
                    >
                      No ledgers found
                    </td>
                  </tr>
                ) : (
                  grouped.map((grp) => (
                    <GroupSection
                      key={grp.group}
                      group={grp.group}
                      items={grp.items}
                      totalDebit={grp.totalDebit}
                      totalCredit={grp.totalCredit}
                      selectedId={selectedLedger?.id ?? null}
                      onSelect={(l) =>
                        setSelectedLedger((p) => (p?.id === l.id ? null : l))
                      }
                    />
                  ))
                )}
              </AnimatePresence>
            </tbody>
          </table>
        </div>

        {/* Mobile backdrop */}
        <AnimatePresence>
          {selectedLedger && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="md:hidden fixed inset-0 z-30 bg-black/40"
              onClick={() => setSelectedLedger(null)}
            />
          )}
        </AnimatePresence>

        {/* Side panel */}
        <AnimatePresence>
          {selectedLedger && (
            <LedgerPanel
              ledger={selectedLedger}
              vouchers={vouchers}
              onClose={() => setSelectedLedger(null)}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function GroupSection({
  group,
  items,
  totalDebit,
  totalCredit,
  selectedId,
  onSelect,
}: {
  group: string;
  items: Ledger[];
  totalDebit: number;
  totalCredit: number;
  selectedId: string | null;
  onSelect: (l: Ledger) => void;
}) {
  return (
    <>
      {/* Group header row */}
      <tr className="bg-muted/30">
        <td className="px-4 py-2 text-left" colSpan={3}>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              {group}
            </span>
            <span className="text-[10px] bg-muted text-muted-foreground px-1.5 py-0.5 rounded-full num">
              {items.length}
            </span>
          </div>
        </td>
        <td className="px-4 py-2 text-right">
          <span className="num text-[11px] font-semibold text-muted-foreground">
            {formatCurrency(totalDebit + totalCredit, true)}
          </span>
        </td>
        <td />
      </tr>

      {/* Ledger rows */}
      {items.map((ledger, i) => {
        const isSelected = selectedId === ledger.id;
        return (
          <motion.tr
            key={ledger.id}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: i * 0.04, duration: 0.15 }}
            onClick={() => onSelect(ledger)}
            className={cn(
              "cursor-pointer border-b border-border/50 transition-colors duration-100",
              isSelected
                ? "bg-primary/5 border-l-2 border-l-primary"
                : "hover:bg-muted/50"
            )}
          >
            {/* Name + subtitle */}
            <td className="px-4 py-2.5 min-w-[200px]">
              <p className="text-xs font-medium text-foreground">{ledger.name}</p>
              {(ledger.city !== "—" || ledger.gstin !== "—") && (
                <p className="text-[11px] text-muted-foreground truncate max-w-[220px]">
                  {[ledger.city !== "—" && ledger.city, ledger.gstin !== "—" && ledger.gstin]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </td>

            {/* Debit */}
            <td className="px-4 py-2.5 text-right">
              <span className="num text-xs text-foreground">
                {ledger.debit > 0 ? formatCurrency(ledger.debit) : "—"}
              </span>
            </td>

            {/* Credit */}
            <td className="px-4 py-2.5 text-right">
              <span className="num text-xs text-foreground">
                {ledger.credit > 0 ? formatCurrency(ledger.credit) : "—"}
              </span>
            </td>

            {/* Balance */}
            <td className="px-4 py-2.5 text-right">
              <span
                className={cn(
                  "num text-xs font-semibold",
                  ledger.balType === "Dr" ? "text-danger" : "text-success"
                )}
              >
                {formatCurrency(ledger.balance)}
              </span>
            </td>

            {/* Dr/Cr badge */}
            <td className="px-4 py-2.5 text-center">
              <DrCrBadge type={ledger.balType} />
            </td>
          </motion.tr>
        );
      })}
    </>
  );
}

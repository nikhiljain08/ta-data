"use client";

import { Suspense, useState, useMemo, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  useReactTable,
  getCoreRowModel,
  getFilteredRowModel,
  flexRender,
  type ColumnDef,
  type Row,
} from "@tanstack/react-table";
import {
  Download,
  Search,
  X,
  Calendar,
  Users,
  DollarSign,
  ExternalLink,
  FileDown,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VoucherTypeBadge } from "@/components/ui/status-badge";
import { formatCurrency } from "@/lib/data";
import { useVouchers, type Voucher } from "@/hooks/use-tally-data";
import { cn } from "@/lib/utils";
import { useUrlState } from "@/hooks/use-url-state";
import { pickOne } from "@/lib/url-state";
import { csvFileName, downloadCsv, toCsv } from "@/lib/csv";

// Types
type TabKey = "all" | "sales" | "purchase" | "receipt" | "payment" | "journal";

// Skeleton row component
function SkeletonRow() {
  return (
    <tr>
      <td className="px-3 py-3">
        <div className="h-3.5 w-3.5 skeleton-shimmer rounded" />
      </td>
      <td className="px-3 py-3">
        <div className="h-3 w-28 skeleton-shimmer rounded" />
      </td>
      <td className="px-3 py-3">
        <div className="space-y-1.5">
          <div className="h-3 w-36 skeleton-shimmer rounded" />
          <div className="h-2.5 w-24 skeleton-shimmer rounded" />
        </div>
      </td>
      <td className="px-3 py-3">
        <div className="h-5 w-20 skeleton-shimmer rounded-full" />
      </td>
      <td className="px-3 py-3 text-right">
        <div className="h-3 w-16 skeleton-shimmer rounded ml-auto" />
      </td>
      <td className="px-3 py-3 text-right">
        <div className="h-3 w-20 skeleton-shimmer rounded ml-auto" />
      </td>
    </tr>
  );
}

// Side panel component
function VoucherPanel({
  voucher,
  onClose,
}: {
  voucher: Voucher;
  onClose: () => void;
}) {
  // The list carries no ledger lines; they are read when a voucher is opened.
  const { data: detail } = useQuery({
    queryKey: ["voucher-detail", voucher.id],
    queryFn: async () => (await fetch(`/w/api/data/voucher/${voucher.id}`)).json() as Promise<{ ledger_entries?: { ledger_name: string; is_deemed_positive: boolean; amount: number }[] }>,
  });
  const entries = voucher.entries.length > 0
    ? voucher.entries
    : (detail?.ledger_entries ?? []).map((e) => ({ ledger: e.ledger_name, type: e.is_deemed_positive ? "Dr" : "Cr", amount: Math.abs(e.amount) }));
  return (
    <motion.div
      key={voucher.id}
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
      {/* Panel header */}
      <div className="flex items-start justify-between p-4 border-b border-border">
        <div className="flex flex-col gap-1.5">
          <VoucherTypeBadge type={voucher.type} />
          <h3 className="text-sm font-semibold text-foreground num">
            {voucher.number}
          </h3>
          <p className="text-xs text-muted-foreground flex items-center gap-1">
            <Calendar className="h-3 w-3" />
            {voucher.date}
          </p>
        </div>
        <button
          onClick={onClose}
          className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Panel body - scrollable */}
      <div className="flex-1 overflow-y-auto p-4 space-y-5">
        {/* Party info */}
        <section>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Party Details
          </p>
          <div className="space-y-2">
            <InfoRow label="Party" value={voucher.party} />
            <InfoRow label="Reference" value={voucher.number} />
            <InfoRow label="GST type" value={voucher.gst} />
          </div>
        </section>

        {/* Ledger entries */}
        <section>
          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">
            Ledger Entries
          </p>
          <div className="rounded-lg border border-border overflow-hidden">
            {entries.map((entry, i) => (
              <div
                key={i}
                className={cn(
                  "flex items-center justify-between px-3 py-2 text-xs",
                  i > 0 && "border-t border-border"
                )}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
                  <span
                    className={cn(
                      "shrink-0 text-[10px] font-bold px-1 rounded",
                      entry.type === "Dr"
                        ? "text-danger bg-danger/10"
                        : "text-success bg-success/10"
                    )}
                  >
                    {entry.type}
                  </span>
                  <span className="text-foreground truncate">{entry.ledger}</span>
                </div>
                <span className="num text-xs text-foreground shrink-0 ml-2">
                  {formatCurrency(entry.amount, true)}
                </span>
              </div>
            ))}
          </div>
        </section>

        {/* Total */}
        <div className="flex items-center justify-between px-3 py-2 bg-muted/50 rounded-lg">
          <span className="text-xs font-semibold text-foreground">Total</span>
          <span className="num text-sm font-bold text-foreground">
            {formatCurrency(voucher.amount)}
          </span>
        </div>
      </div>

      {/* Panel footer */}
      <div className="flex gap-2 p-4 border-t border-border">
        <Button variant="ghost" size="sm" className="flex-1 gap-1.5" nativeButton={false} render={<Link href={`/voucher/${voucher.id}`} />}>
          <ExternalLink className="h-3.5 w-3.5" />
          Open full page
        </Button>
        <Button size="sm" className="flex-1 gap-1.5">
          <FileDown className="h-3.5 w-3.5" />
          Download PDF
        </Button>
      </div>
    </motion.div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <span className="text-xs text-muted-foreground shrink-0">{label}</span>
      <span className="text-xs text-foreground text-right">{value}</span>
    </div>
  );
}

const TAB_KEYS = ["all", "sales", "purchase", "receipt", "payment", "journal"] as const;

export default function VouchersPage() {
  return (
    <Suspense fallback={null}>
      <VouchersView />
    </Suspense>
  );
}

function VouchersView() {
  const { data: allVouchers = [], isLoading: loading } = useVouchers();
  const [selectedVoucher, setSelectedVoucher] = useState<Voucher | null>(null);
  const [tabParam, setTabParam] = useUrlState("type");
  const activeTab: TabKey = pickOne(tabParam, TAB_KEYS, "all");
  const setActiveTab = (t: TabKey) => setTabParam(t === "all" ? null : t);
  const [urlQ, setUrlQ] = useUrlState("q");
  const [searchQuery, setSearchQuery] = useState(urlQ);
  useEffect(() => {
    if (searchQuery === urlQ) return;
    const t = setTimeout(() => setUrlQ(searchQuery || null), 250);
    return () => clearTimeout(t);
  }, [searchQuery, urlQ, setUrlQ]);
  const [rowSelection, setRowSelection] = useState<Record<string, boolean>>({});
  const [dateChip, setDateChip] = useState(false);
  const [partyChip, setPartyChip] = useState(false);
  const [amountChip, setAmountChip] = useState(false);

  // Compute tab counts from real data
  const tabCounts = useMemo(() => ({
    all:      allVouchers.length,
    sales:    allVouchers.filter((v) => v.type === "sales").length,
    purchase: allVouchers.filter((v) => v.type === "purchase").length,
    receipt:  allVouchers.filter((v) => v.type === "receipt").length,
    payment:  allVouchers.filter((v) => v.type === "payment").length,
    journal:  allVouchers.filter((v) => v.type === "journal").length,
  }), [allVouchers]);

  const TABS = [
    { key: "all"      as TabKey, label: "All",      count: tabCounts.all },
    { key: "sales"    as TabKey, label: "Sales",    count: tabCounts.sales },
    { key: "purchase" as TabKey, label: "Purchase", count: tabCounts.purchase },
    { key: "receipt"  as TabKey, label: "Receipt",  count: tabCounts.receipt },
    { key: "payment"  as TabKey, label: "Payment",  count: tabCounts.payment },
    { key: "journal"  as TabKey, label: "Journal",  count: tabCounts.journal },
  ];

  // Filter data
  const filteredData = useMemo<Voucher[]>(() => {
    let data = allVouchers;
    if (activeTab !== "all") {
      data = data.filter((v) => v.type === activeTab);
    }
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      data = data.filter(
        (v) =>
          v.number.toLowerCase().includes(q) ||
          v.party.toLowerCase().includes(q) ||
          v.narration.toLowerCase().includes(q)
      );
    }
    return data;
  }, [allVouchers, activeTab, searchQuery]);

  // TanStack table columns
  const columns = useMemo<ColumnDef<Voucher>[]>(
    () => [
      {
        id: "select",
        header: ({ table }) => (
          <input
            type="checkbox"
            className="h-3.5 w-3.5 accent-primary cursor-pointer"
            checked={table.getIsAllRowsSelected()}
            onChange={table.getToggleAllRowsSelectedHandler()}
          />
        ),
        cell: ({ row }) => (
          <input
            type="checkbox"
            className="h-3.5 w-3.5 accent-primary cursor-pointer"
            checked={row.getIsSelected()}
            onChange={row.getToggleSelectedHandler()}
            onClick={(e) => e.stopPropagation()}
          />
        ),
        size: 40,
      },
      {
        accessorKey: "number",
        header: "Voucher No.",
        cell: ({ getValue }) => (
          <span className="num text-xs font-medium text-primary cursor-pointer hover:underline">
            {getValue<string>()}
          </span>
        ),
        size: 130,
      },
      {
        id: "partyNarration",
        header: "Party / Narration",
        cell: ({ row }) => (
          <div className="min-w-0">
            <p className="text-xs font-medium text-foreground truncate">
              {row.original.party}
            </p>
            <p className="text-[11px] text-muted-foreground truncate">
              {row.original.narration}
            </p>
          </div>
        ),
        size: 200,
      },
      {
        accessorKey: "type",
        header: "Type",
        cell: ({ getValue }) => <VoucherTypeBadge type={getValue<string>()} />,
        size: 110,
      },
      {
        accessorKey: "amount",
        header: () => <div className="text-right">Amount</div>,
        cell: ({ getValue }) => (
          <div className="text-right num text-xs font-medium text-foreground">
            {formatCurrency(getValue<number>())}
          </div>
        ),
        size: 120,
      },
      {
        accessorKey: "date",
        header: () => <div className="text-right">Date</div>,
        cell: ({ getValue }) => (
          <div className="text-right text-xs text-muted-foreground num">
            {getValue<string>()}
          </div>
        ),
        size: 100,
      },
    ],
    []
  );

  // TanStack Table is not memoizable by React Compiler; the compiler skips this component
  // eslint-disable-next-line react-hooks/incompatible-library
  const table = useReactTable({
    data: filteredData,
    columns,
    state: { rowSelection },
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
    getRowId: (row) => row.id,
  });

  const handleRowClick = (row: Row<Voucher>) => {
    setSelectedVoucher((prev) =>
      prev?.id === row.original.id ? null : row.original
    );
  };

  return (
    <div className="flex flex-col h-full page-enter">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 md:px-6 py-3 md:py-4 border-b border-border shrink-0">
        <div className="flex items-center gap-2 md:gap-3">
          <h1 className="text-base md:text-lg font-semibold text-foreground tracking-tight">Vouchers</h1>
          <span className="inline-flex items-center px-2 py-0.5 rounded-full bg-muted text-muted-foreground text-[11px] font-medium num">
            {allVouchers.length.toLocaleString()}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-1.5"
            disabled={filteredData.length === 0}
            title="Downloads the rows shown (up to 1000)"
            onClick={() =>
              downloadCsv(
                csvFileName("vouchers"),
                toCsv(
                  ["Voucher No", "Date", "Type", "Party", "Narration", "Amount"],
                  filteredData.map((v) => [v.number, v.date, v.type, v.party, v.narration, v.amount.toFixed(2)]),
                ),
              )
            }
          >
            <Download className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Export</span>
          </Button>
        </div>
      </div>

      {/* Tab row */}
      <div className="flex items-center gap-1 px-6 border-b border-border shrink-0 overflow-x-auto">
        {TABS.map((tab) => (
          <button
            key={tab.key}
            onClick={() => {
              setActiveTab(tab.key);
              setSelectedVoucher(null);
            }}
            className={cn(
              "relative flex items-center gap-1.5 px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap",
              activeTab === tab.key
                ? "text-primary"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            {tab.label}
            <span
              className={cn(
                "inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold num transition-colors",
                activeTab === tab.key
                  ? "bg-primary/10 text-primary"
                  : "bg-muted text-muted-foreground"
              )}
            >
              {tab.count.toLocaleString()}
            </span>
            {activeTab === tab.key && (
              <motion.div
                layoutId="tab-underline"
                className="absolute bottom-0 left-0 right-0 h-0.5 bg-primary rounded-t-full"
                transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              />
            )}
          </button>
        ))}
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-2 px-6 py-2.5 border-b border-border shrink-0">
        <div className="flex items-center gap-1.5 flex-1">
          <FilterChip
            icon={<Calendar className="h-3 w-3" />}
            label="This month"
            active={dateChip}
            onToggle={() => setDateChip((p) => !p)}
          />
          <FilterChip
            icon={<Users className="h-3 w-3" />}
            label="All parties"
            active={partyChip}
            onToggle={() => setPartyChip((p) => !p)}
          />
          <FilterChip
            icon={<DollarSign className="h-3 w-3" />}
            label="Any amount"
            active={amountChip}
            onToggle={() => setAmountChip((p) => !p)}
          />
        </div>
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Search vouchers…"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-7 text-xs w-52"
          />
          {searchQuery && (
            <button
              onClick={() => setSearchQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* Content: table + side panel */}
      <div className="flex flex-1 min-h-0 overflow-hidden">
        {/* Main table area */}
        <div className="flex-1 overflow-auto">
          <table className="w-full min-w-[560px] text-sm border-collapse">
            <thead className="sticky top-0 z-10 bg-card border-b border-border">
              {table.getHeaderGroups().map((hg) => (
                <tr key={hg.id}>
                  {hg.headers.map((header) => (
                    <th
                      key={header.id}
                      style={{ width: header.getSize() }}
                      className="px-3 py-2.5 text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap"
                    >
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                    </th>
                  ))}
                </tr>
              ))}
            </thead>
            <tbody>
              <AnimatePresence>
                {loading ? (
                  Array.from({ length: 6 }).map((_, i) => (
                    <SkeletonRow key={i} />
                  ))
                ) : table.getRowModel().rows.length === 0 ? (
                  <tr>
                    <td
                      colSpan={columns.length}
                      className="px-3 py-16 text-center text-sm text-muted-foreground"
                    >
                      No vouchers found
                    </td>
                  </tr>
                ) : (
                  table.getRowModel().rows.map((row) => {
                    const isSelected = selectedVoucher?.id === row.original.id;
                    return (
                      <motion.tr
                        key={row.id}
                        initial={{ opacity: 0, y: 4 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.15 }}
                        onClick={() => handleRowClick(row)}
                        className={cn(
                          "cursor-pointer border-b border-border/50 transition-colors duration-100",
                          isSelected
                            ? "bg-primary/5 border-l-2 border-l-primary"
                            : "hover:bg-muted/50"
                        )}
                      >
                        {row.getVisibleCells().map((cell) => (
                          <td
                            key={cell.id}
                            style={{ width: cell.column.getSize() }}
                            className="px-3 py-2.5"
                          >
                            {flexRender(
                              cell.column.columnDef.cell,
                              cell.getContext()
                            )}
                          </td>
                        ))}
                      </motion.tr>
                    );
                  })
                )}
              </AnimatePresence>
            </tbody>
          </table>
        </div>

        {/* Mobile backdrop */}
        <AnimatePresence>
          {selectedVoucher && (
            <motion.div
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              className="md:hidden fixed inset-0 z-30 bg-black/40"
              onClick={() => setSelectedVoucher(null)}
            />
          )}
        </AnimatePresence>

        {/* Side panel */}
        <AnimatePresence>
          {selectedVoucher && (
            <VoucherPanel
              voucher={selectedVoucher}
              onClose={() => setSelectedVoucher(null)}
            />
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function FilterChip({
  icon,
  label,
  active,
  onToggle,
}: {
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      onClick={onToggle}
      className={cn(
        "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium transition-all duration-150 border",
        active
          ? "bg-primary/10 text-primary border-primary/30"
          : "bg-muted/50 text-muted-foreground border-border hover:bg-muted hover:text-foreground"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

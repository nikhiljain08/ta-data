import { cn } from "@/lib/utils";

interface TableSkeletonProps {
  rows?: number;
  cols?: number;
  className?: string;
  colWidths?: string[];
}

export function TableSkeleton({ rows = 8, cols = 5, className, colWidths }: TableSkeletonProps) {
  return (
    <div className={cn("divide-y divide-border/60", className)}>
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-3">
          {Array.from({ length: cols }).map((_, c) => (
            <div
              key={c}
              className="h-3 bg-muted skeleton-shimmer rounded"
              style={{ width: colWidths?.[c] ?? `${100 / cols}%`, flex: colWidths ? "0 0 auto" : 1 }}
            />
          ))}
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ count = 8, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("grid grid-cols-2 gap-4 lg:grid-cols-4", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="rounded-3xl bg-card p-5">
          <div className="h-2.5 w-14 bg-muted skeleton-shimmer rounded mb-2" />
          <div className="h-4 w-10 bg-muted skeleton-shimmer rounded" />
        </div>
      ))}
    </div>
  );
}

export function DetailSkeleton() {
  return (
    <div className="min-h-full px-4 pb-8 pt-4 md:pl-3 md:pr-7">
      <div className="h-3 w-24 bg-muted skeleton-shimmer rounded mb-4" />
      <div className="flex items-center justify-between mb-6">
        <div>
          <div className="h-6 w-48 bg-muted skeleton-shimmer rounded mb-2" />
          <div className="h-3 w-64 bg-muted skeleton-shimmer rounded" />
        </div>
        <div className="text-right">
          <div className="h-3 w-20 bg-muted skeleton-shimmer rounded mb-2 ml-auto" />
          <div className="h-6 w-28 bg-muted skeleton-shimmer rounded ml-auto" />
        </div>
      </div>
      <div className="h-9 w-72 bg-muted skeleton-shimmer rounded-xl mb-6" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {[0, 1].map((i) => (
          <div key={i} className="rounded-3xl bg-card p-5">
            <div className="h-2.5 w-24 bg-muted skeleton-shimmer rounded mb-4" />
            {Array.from({ length: 5 }).map((_, r) => (
              <div key={r} className="flex justify-between py-2 border-b border-border/50 last:border-0">
                <div className="h-3 w-20 bg-muted skeleton-shimmer rounded" />
                <div className="h-3 w-28 bg-muted skeleton-shimmer rounded" />
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

export function ListRowsSkeleton({ count = 6, className }: { count?: number; className?: string }) {
  return (
    <div className={cn("divide-y divide-border/60", className)}>
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="flex items-center justify-between px-4 py-2.5">
          <div className="space-y-1.5">
            <div className="h-3 w-32 bg-muted skeleton-shimmer rounded" />
            <div className="h-2.5 w-20 bg-muted skeleton-shimmer rounded" />
          </div>
          <div className="h-3 w-16 bg-muted skeleton-shimmer rounded" />
        </div>
      ))}
    </div>
  );
}

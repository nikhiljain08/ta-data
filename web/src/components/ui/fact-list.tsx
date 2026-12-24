import type { ReactNode } from "react";

/** Label and value pairs, one per line. */
export function FactList({ facts }: { facts: readonly (readonly [string, ReactNode])[] }) {
  return (
    <dl className="mt-3 text-sm">
      {facts.map(([label, value]) => (
        <div key={label} className="flex min-h-10 items-center justify-between gap-4 border-b border-border py-2 last:border-0">
          <dt className="shrink-0 text-muted-foreground">{label}</dt>
          <dd className="min-w-0 break-words text-right font-semibold text-foreground">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

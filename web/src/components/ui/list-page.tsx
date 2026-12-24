import { Suspense, type ReactNode } from "react";
import { PageHeader } from "@/components/ui/page-header";

/**
 * The frame of a list page. It fills the window so the table scrolls inside its own box, with the column
 * names and the pager always in sight; on a short or narrow window it keeps a minimum height and the page scrolls.
 */
export function ListPage({ title, subtitle, note, children }: { title: string; subtitle?: string; note?: string; children: ReactNode }) {
  return (
    <div className="page-enter flex h-full min-h-[54rem] flex-col px-4 pb-4 pt-4 md:min-h-[38rem] md:pb-6 md:pl-3 md:pr-7 print:block print:h-auto">
      <PageHeader title={title} subtitle={subtitle} className="mb-4" />
      {note && (
        <p className="mb-4 flex items-start gap-2.5 text-sm text-muted-foreground">
          <span aria-hidden className="mt-[5px] size-2.5 shrink-0 rounded-full bg-[var(--amber)]" />
          <span className="max-w-4xl">{note}</span>
        </p>
      )}
      <Suspense fallback={null}>{children}</Suspense>
    </div>
  );
}

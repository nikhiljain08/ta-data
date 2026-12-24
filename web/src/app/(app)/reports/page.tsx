import { ReportCard } from "@/components/reports/report-card";
import { PageHeader } from "@/components/ui/page-header";
import { Panel, PanelHeader } from "@/components/ui/panel";
import { ReadOnlyBadge } from "@/components/ui/read-only-badge";
import { REPORTS, REPORT_GROUPS, type ReportGroup } from "@/lib/reports/catalog";
import { cn } from "@/lib/utils";

/** Panel width, then the cards across it: every card on the page comes out the same size. */
const LAYOUT: Record<ReportGroup, [string, string]> = {
  statements: ["xl:col-span-4", "sm:grid-cols-2 lg:grid-cols-3"],
  registers: ["xl:col-span-3", "sm:grid-cols-2 lg:grid-cols-3"],
  dues: ["", ""],
};

export default function ReportsPage() {
  return (
    <div className="min-h-full px-4 pb-8 pt-4 md:pl-3 md:pr-7">
      <PageHeader title="Reports" subtitle="Every report can be printed or saved as a CSV file." actions={<ReadOnlyBadge />} />
      <div className="grid gap-4 xl:grid-cols-4">
        {REPORT_GROUPS.map((g, i) => {
          const [panel, cards] = LAYOUT[g.key];
          return (
            <Panel key={g.key} order={i} label={g.label} className={cn("flex flex-col", panel)}>
              <PanelHeader title={g.label} />
              <ul className={cn("mt-4 grid flex-1 gap-3", cards)}>
                {REPORTS.filter((r) => r.group === g.key).map((r) => <li key={r.slug}><ReportCard report={r} /></li>)}
              </ul>
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

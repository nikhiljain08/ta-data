import { AppShell } from "@/components/sidebar";
import { Breadcrumbs, Topbar } from "@/components/topbar";
import { ShellBanner } from "@/components/shell-status";
import { SetupBanner } from "@/components/agent-panel";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a href="#content" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:text-sm print:hidden">Skip to content</a>
    <AppShell>
      <div className="print:hidden">
        <Topbar />
        <SetupBanner />
        <ShellBanner />
        <Breadcrumbs />
      </div>
      <main id="content" tabIndex={-1} className="outline-none print-flow min-h-0 flex-1 overflow-auto print:overflow-visible">
        {children}
      </main>
    </AppShell>
    </>
  );
}

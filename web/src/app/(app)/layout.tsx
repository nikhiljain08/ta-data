import { AppShell } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { ShellBanner } from "@/components/shell-status";
import { SetupBanner } from "@/components/agent-panel";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <Topbar />
      <SetupBanner />
      <ShellBanner />
      <main className="print-flow flex-1 overflow-auto">
        {children}
      </main>
    </AppShell>
  );
}

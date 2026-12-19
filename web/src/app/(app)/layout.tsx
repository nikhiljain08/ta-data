import { AppShell } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { SetupBanner } from "@/components/agent-panel";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <Topbar />
      <SetupBanner />
      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </AppShell>
  );
}

import { AppShell } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      <Topbar />
      <main className="flex-1 overflow-auto">
        {children}
      </main>
    </AppShell>
  );
}

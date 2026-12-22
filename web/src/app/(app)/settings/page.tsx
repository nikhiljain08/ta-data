"use client";

import { SettingsSection } from "@/components/agent/settings-panels";
import { PageHeader } from "@/components/ui/page-header";

export default function SettingsPage() {
  return (
    <div className="min-h-full px-4 py-6 md:px-6 lg:px-8">
      <PageHeader title="Settings" subtitle="PIN, backup, updates and details about this copy of TallySync." />
      <SettingsSection />
    </div>
  );
}

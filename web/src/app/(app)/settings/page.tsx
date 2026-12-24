"use client";

import { SettingsSection } from "@/components/agent/settings-panels";
import { PageHeader } from "@/components/ui/page-header";

export default function SettingsPage() {
  return (
    <div className="min-h-full px-4 pb-8 pt-4 md:pl-3 md:pr-7">
      <PageHeader kicker="TallySync" title="Settings" subtitle="PIN, phone access, backup and updates." />
      <SettingsSection />
    </div>
  );
}

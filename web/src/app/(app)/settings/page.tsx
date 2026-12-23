"use client";

import { SettingsSection } from "@/components/agent/settings-panels";
import { PageHeader } from "@/components/ui/page-header";

export default function SettingsPage() {
  return (
    <div className="mx-auto min-h-full w-full max-w-2xl px-4 py-6 md:px-6">
      <PageHeader title="Settings" subtitle="PIN, phone access, backup and updates." className="mb-6" />
      <SettingsSection />
    </div>
  );
}

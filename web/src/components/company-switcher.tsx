"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { Building2, Check } from "lucide-react";
import { cn } from "@/lib/utils";

export type CompanyOption = { id: string; name: string };

// The URL is the only state: /o/<org>/c/<company or all>/...
export function CompanySwitcher({ orgId, companies }: { orgId: string; companies: CompanyOption[] }) {
  const params = useParams<{ companyId?: string }>();
  const current = params.companyId ?? "all";

  const rows = [{ id: "all", name: "All companies" }, ...companies];

  return (
    <div className="px-2 py-2">
      <div className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
        Companies
      </div>
      {rows.map((c) => (
        <Link
          key={c.id}
          href={`/o/${orgId}/c/${c.id}`}
          aria-current={current === c.id ? "page" : undefined}
          className={cn(
            "flex items-center gap-2 px-2 py-1.5 rounded-md text-sm mb-0.5",
            current === c.id
              ? "bg-primary/10 text-primary font-medium"
              : "text-sidebar-foreground hover:bg-sidebar-accent"
          )}
        >
          <Building2 className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          <span className="flex-1 truncate">{c.name}</span>
          {current === c.id && <Check className="h-3.5 w-3.5 shrink-0" />}
        </Link>
      ))}
    </div>
  );
}
